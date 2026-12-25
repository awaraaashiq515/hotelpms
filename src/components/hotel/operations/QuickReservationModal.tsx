'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { accommodationGstRate } from '@/lib/hotel/gst-service';
import { createPortal } from 'react-dom';
import {
  X,
  Plus,
  User,
  Phone,
  Mail,
  Loader2,
  Calendar,
  Building2,
  ShieldCheck,
  Utensils,
  Sparkles,
  Waves,
  CreditCard,
  FileText,
  Clock,
  CheckCircle2,
  Upload,
  Coffee,
  Wifi,
  Droplets,
  Car,
  Check,
  ChevronRight,
  Info,
  MapPin,
  Moon,
  Sun,
  BedDouble,
  HeartHandshake,
  Link2,
  RefreshCw,
  TrendingUp,
  Hash,
  ArrowRightLeft,
  Users,
  Search,
  UserCheck,
  Briefcase,
  Trash2,
  UserPlus,
  BadgePercent,
  Receipt,
} from 'lucide-react';
import { toast } from 'sonner';
import { validateGstin } from '@/lib/hotel/gst-validation';


const UNBOOKABLE_ROOM_STATUSES = new Set(['OCCUPIED', 'MAINTENANCE', 'OUT_OF_ORDER', 'OOO', 'BLOCKED']);
function firstBookableRoom<T extends { status?: string | null }>(rooms: T[]): T | undefined {
  return rooms.find((r) => !UNBOOKABLE_ROOM_STATUSES.has(String(r.status || '').toUpperCase()));
}

export interface RoomOption {
  id: string;
  roomNumber: string;
  roomTypeName: string;
  roomTypeId: string;
  baseRate: number;
  baseOccupancy?: number;
  extraAdultRate?: number;
  extraChildRate?: number;
  status?: string;
  housekeepingStatus?: string;
  floor?: string;
}

interface SelectedRoomRow {
  key: string;
  roomTypeId: string;
  roomId: string;
  ratePerNight: number;
  adults: number;
  children: number;
}

interface AgentOption {
  id: string;
  name: string;
  agentCode: string;
  phone: string;
  email?: string | null;
  companyName?: string | null;
  gstNumber?: string | null;
  address?: string | null;
  commissionRate: number;
  isActive: boolean;
  isBlocked?: boolean;
}

interface QuickReservationModalProps {
  isOpen: boolean;
  roomsList: RoomOption[];
  onClose: () => void;
  onCreated: () => void;
  initialArrivalDate?: string;
  initialDepartureDate?: string;
  initialRoomId?: string;
  initialGuestData?: {
    id?: string;
    firstName?: string;
    lastName?: string;
    mobile?: string;
    email?: string;
    notes?: string;
    idType?: string;
    idNumber?: string;
    address?: string;
    nationality?: string;
    companyName?: string;
    gstNumber?: string;
    billingAddress?: string;
    segment?: string;
  } | null;
  initialEmailBooking?: {
    id: string;
    source?: string;
    subject?: string;
    guestName?: string;
    guestEmail?: string;
    guestPhone?: string;
    checkIn?: string;
    checkOut?: string;
    amount?: number;
    adults?: number;
    children?: number;
    mealPlan?: string;
    roomCategory?: string;
    roomsCount?: number;
    specialRequests?: string;
    isPrepaid?: boolean;
    gstNumber?: string;
    companyName?: string;
    billingAddress?: string;
  } | null;
  editingBooking?: any | null;
}

// Room allocation mode
type RoomAllocMode = 'auto' | 'select' | 'link' | 'replace' | 'upgrade';

// ── Meal Plans ─────────────────────────────────────────────────────────────
const MEAL_PLANS = [
  {
    id: 'EP',
    code: 'EP',
    name: 'EP (European Plan - Room Only)',
    desc: 'Room stay only. Meals charged separately on consumption.',
    costPerPersonPerNight: 0,
    badge: 'Popular for Business',
  },
  {
    id: 'CP',
    code: 'CP',
    name: 'CP (Continental Plan - Breakfast)',
    desc: 'Includes daily complimentary buffet breakfast for all guests.',
    costPerPersonPerNight: 350,
    badge: 'Recommended',
  },
  {
    id: 'MAP',
    code: 'MAP',
    name: 'MAP (Modified American - Half Board)',
    desc: 'Includes daily breakfast + dinner (or lunch) buffet spread.',
    costPerPersonPerNight: 850,
    badge: 'Best Value for Families',
  },
  {
    id: 'AP',
    code: 'AP',
    name: 'AP (American Plan - Full Board)',
    desc: 'All 3 meals included: Daily Breakfast, Lunch & Dinner buffet.',
    costPerPersonPerNight: 1400,
    badge: 'All Inclusive Luxury',
  },
];

// ── Spa Packages ───────────────────────────────────────────────────────────
const SPA_PACKAGES = [
  { id: 'NONE', name: 'No Spa Package (₹0)', price: 0, desc: 'Guest can book spa later during stay' },
  { id: 'COMPLIMENTARY_WELCOME', name: '🎁 Complimentary Welcome Foot Reflexology (₹0 - Free)', price: 0, desc: '15-min relaxing foot massage voucher on arrival' },
  { id: 'SWEDISH_60MIN', name: 'Swedish Relaxation Massage - 60 Min (₹1,800)', price: 1800, desc: 'Full body relaxing aromatherapy with essential oils' },
  { id: 'DEEP_TISSUE', name: 'Deep Tissue & Herbal Steam Bath - 75 Min (₹2,500)', price: 2500, desc: 'Targeted muscle relief + aromatic steam bath' },
  { id: 'AYURVEDIC', name: 'Traditional Ayurvedic Rejuvenation - 90 Min (₹3,200)', price: 3200, desc: 'Abhyanga warm herbal oil therapy + Shirodhara' },
  { id: 'COUPLE_SPA', name: 'Royal Couple Wellness Spa Journey (₹4,500)', price: 4500, desc: 'Dual massage suite, jacuzzis, wine & chocolate therapy' },
];

// ── Pool Access Options ───────────────────────────────────────────────────
const POOL_OPTIONS = [
  { id: 'COMPLIMENTARY', name: 'Complimentary Swimming Pool Access (₹0)', price: 0, desc: 'Unlimited pool access during guest stay' },
  { id: 'VIP_CABANA', name: 'VIP Cabana, Jacuzzi & Sunset Pass (₹800)', price: 800, desc: 'Private pool cabana, jacuzzi access & mocktails' },
  { id: 'NONE', name: 'No Pool Access', price: 0, desc: 'Pool facility excluded' },
];

// ── ID Proof Types ────────────────────────────────────────────────────────
const ID_TYPES = [
  'Aadhaar Card',
  'Passport',
  'Driving License',
  'Voter ID Card',
  'PAN Card',
  'Government Employee ID',
  'Foreign Citizen ID',
];

export const POPULAR_HOTEL_OFFERS = [
  {
    id: 'SPA20',
    title: 'Flat 20% OFF on Spa Treatments & Massages',
    code: 'SPA20',
    badge: '💆 SPA DEAL',
  },
  {
    id: 'HAPPYHOUR',
    title: 'Happy Hours: 1+1 Free on Cocktails & Mocktails (5 PM - 8 PM)',
    code: 'HAPPYHOUR',
    badge: '🍹 1+1 DRINKS',
  },
  {
    id: 'DINING15',
    title: '15% OFF on In-Room Dining & Room Service Orders',
    code: 'DINE15',
    badge: '🍽️ FOOD OFFER',
  },
  {
    id: 'WELCOME_VIP',
    title: 'Complimentary Welcome Drink, Chef’s Special Cake & Fruit Basket',
    code: 'VIPWELCOME',
    badge: '🎂 VIP PERK',
  },
  {
    id: 'POOLPASS',
    title: 'Complimentary Heated Pool & Jacuzzi Pass for 2 Guests',
    code: 'SPLASHFREE',
    badge: '🏊 POOL PASS',
  },
  {
    id: 'CAB10',
    title: 'Flat 10% OFF on Airport Transfers & City Sightseeing Taxi',
    code: 'AIRPORT10',
    badge: '🚕 CAB DISCOUNT',
  },
  {
    id: 'CUSTOM',
    title: 'Custom Offer / Personalized Voucher',
    code: '',
    badge: '✨ CUSTOM',
  },
];

export function QuickReservationModal({
  isOpen,
  roomsList,
  onClose,
  onCreated,
  initialArrivalDate,
  initialDepartureDate,
  initialRoomId,
  initialGuestData,
  initialEmailBooking,
  editingBooking,
}: QuickReservationModalProps) {
  const [mounted, setMounted] = useState(false);
  const [aiReadingEmail, setAiReadingEmail] = useState(false);
  const [aiFilledFromEmail, setAiFilledFromEmail] = useState(false);
  const [mealPlanRates, setMealPlanRates] = useState<Record<string, number>>({
    EP: 0,
    CP: 350,
    MAP: 850,
    AP: 1400,
  });
  const [customMealRates, setCustomMealRates] = useState<Record<string, number>>({});

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/hotel/meal-plan-rates')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data) {
          setMealPlanRates(d.data);
        }
      })
      .catch(() => {});
  }, [isOpen]);

  // Navigation tabs for quick jumping
  const [activeSection, setActiveSection] = useState<'guest' | 'gst' | 'stay' | 'meals' | 'offers' | 'billing'>('guest');
  const formRef = useRef<HTMLFormElement>(null);
  const isProgrammaticScrollRef = useRef(false);

  const scrollToSection = (sectionKey: 'guest' | 'gst' | 'stay' | 'meals' | 'offers' | 'billing') => {
    setActiveSection(sectionKey);
    isProgrammaticScrollRef.current = true;
    const target = document.getElementById(`section-${sectionKey}`);
    const container = formRef.current;
    if (target && container) {
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const scrollOffset = targetRect.top - containerRect.top + container.scrollTop - 12;
      container.scrollTo({
        top: Math.max(0, scrollOffset),
        behavior: 'smooth',
      });
    }
    setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 600);
  };

  const handleFormScroll = () => {
    if (isProgrammaticScrollRef.current) return;
    const container = formRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const probeY = containerRect.top + 140;

    const sectionKeys: ('guest' | 'gst' | 'stay' | 'meals' | 'offers' | 'billing')[] = [
      'guest',
      'gst',
      'stay',
      'meals',
      'offers',
      'billing',
    ];

    for (let i = sectionKeys.length - 1; i >= 0; i--) {
      const el = document.getElementById(`section-${sectionKeys[i]}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= probeY) {
          setActiveSection(sectionKeys[i]);
          break;
        }
      }
    }
  };

  // 1. Guest & ID Proof State
  const [guestFirstName, setGuestFirstName] = useState('');
  const [guestLastName, setGuestLastName] = useState('');
  const [guestMobile, setGuestMobile] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestAddress, setGuestAddress] = useState('');
  const [guestNationality, setGuestNationality] = useState('Indian');
  const [idType, setIdType] = useState('Aadhaar Card');
  const [idNumber, setIdNumber] = useState('');

  // Group Booking (Multiple Guest Names & ID Proofs)
  const [isGroupBooking, setIsGroupBooking] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState<
    { key: string; name: string; phone: string; idType: string; idNumber: string; roomLabel: string }[]
  >([{ key: 'gm-1', name: '', phone: '', idType: 'Aadhaar Card', idNumber: '', roomLabel: '' }]);
  const [documentUrl, setDocumentUrl] = useState('');
  const [documentFileName, setDocumentFileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Returning Customer / Existing Guest Search State ──
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState<any[]>([]);
  const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedExistingGuest, setSelectedExistingGuest] = useState<any | null>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleCustomerSearch = (query: string) => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      setCustomerSearchResults([]);
      setShowCustomerDropdown(false);
      setIsSearchingCustomer(false);
      return;
    }

    setIsSearchingCustomer(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/hotel/guests?search=${encodeURIComponent(trimmed)}&limit=10`);
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setCustomerSearchResults(json.data);
          setShowCustomerDropdown(json.data.length > 0);
        } else {
          setCustomerSearchResults([]);
          setShowCustomerDropdown(false);
        }
      } catch (err) {
        console.error('Customer lookup error:', err);
      } finally {
        setIsSearchingCustomer(false);
      }
    }, 250);
  };

  const handleSelectCustomer = (guest: any) => {
    setSelectedExistingGuest(guest);
    setGuestFirstName(guest.firstName || '');
    setGuestLastName(guest.lastName || '');
    setGuestMobile(guest.mobile || '');
    setGuestEmail(guest.email || '');
    setGuestAddress(guest.address || '');
    setGuestNationality(guest.nationality || 'Indian');
    if (guest.idType) setIdType(guest.idType);
    if (guest.idNumber) setIdNumber(guest.idNumber);

    // Corporate / GST auto-fill if previously stored
    if (guest.gstNumber || guest.companyName) {
      setIsCorporateBooking(true);
      setCompanyName(guest.companyName || '');
      setGstNumber(guest.gstNumber || '');
      setBillingAddress(guest.billingAddress || guest.address || '');
    }

    setShowCustomerDropdown(false);
    setCustomerSearchQuery(`${guest.firstName} ${guest.lastName || ''} (${guest.mobile || ''})`.trim());
    toast.success(`Returning guest ${guest.firstName} selected! Details auto-filled.`);
  };

  const handleClearCustomer = () => {
    setSelectedExistingGuest(null);
    setCustomerSearchQuery('');
    setCustomerSearchResults([]);
    setShowCustomerDropdown(false);
    setGuestFirstName('');
    setGuestLastName('');
    setGuestMobile('');
    setGuestEmail('');
    setGuestAddress('');
    setIdNumber('');
    toast.info('Form cleared for new guest entry.');
  };

  // 2. GST & Corporate Billing State
  const [isCorporateBooking, setIsCorporateBooking] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [billingAddress, setBillingAddress] = useState('');

  // 0. Booking Source & Travel Agent State
  const [bookingSource, setBookingSource] = useState<'DIRECT' | 'AGENT'>('DIRECT');
  const [agentsList, setAgentsList] = useState<AgentOption[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentSearchQuery, setAgentSearchQuery] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [agentCommissionRate, setAgentCommissionRate] = useState<number>(10);
  const [agentVoucherNo, setAgentVoucherNo] = useState('');
  const [agentBillingMode, setAgentBillingMode] = useState<'GUEST_PAYS' | 'BILL_TO_AGENT'>('GUEST_PAYS');
  const [showQuickAddAgent, setShowQuickAddAgent] = useState(false);
  const [quickAgentName, setQuickAgentName] = useState('');
  const [quickAgentPhone, setQuickAgentPhone] = useState('');
  const [quickAgentCompany, setQuickAgentCompany] = useState('');
  const [quickAgentCommission, setQuickAgentCommission] = useState<number>(10);
  const [quickAgentGst, setQuickAgentGst] = useState('');
  const [creatingAgent, setCreatingAgent] = useState(false);

  // 3. Stay & Multi-Room State
  const [selectedRooms, setSelectedRooms] = useState<SelectedRoomRow[]>(() => [
    {
      key: 'room-1',
      roomTypeId: roomsList[0]?.roomTypeId || '',
      roomId: roomsList[0]?.id || '',
      ratePerNight: roomsList[0]?.baseRate || 3500,
      adults: 1,
      children: 0,
    },
  ]);
  const selectedRoomId = selectedRooms[0]?.roomId || '';
  const selectedRoomTypeId = selectedRooms[0]?.roomTypeId || '';
  const ratePerNight = selectedRooms[0]?.ratePerNight ?? 3500;
  const setSelectedRoomId = (rId: string) => {
    const rm = roomsList.find((r) => r.id === rId);
    setSelectedRooms((prev) => {
      const first = prev[0] || { key: 'room-1', roomTypeId: '', roomId: '', ratePerNight: 3500, adults: 1, children: 0 };
      const updatedFirst: SelectedRoomRow = {
        ...first,
        roomId: rId,
        roomTypeId: rm?.roomTypeId || first.roomTypeId,
        ratePerNight: rm?.baseRate ?? first.ratePerNight,
      };
      return [updatedFirst, ...prev.slice(1)];
    });
  };
  const setSelectedRoomTypeId = (typeId: string) => {
    setSelectedRooms((prev) => {
      const first = prev[0] || { key: 'room-1', roomTypeId: '', roomId: '', ratePerNight: 3500, adults: 1, children: 0 };
      return [{ ...first, roomTypeId: typeId }, ...prev.slice(1)];
    });
  };
  const setRatePerNight = (rate: number) => {
    setSelectedRooms((prev) => {
      const first = prev[0] || { key: 'room-1', roomTypeId: '', roomId: '', ratePerNight: 3500, adults: 1, children: 0 };
      return [{ ...first, ratePerNight: rate }, ...prev.slice(1)];
    });
  };
  const [roomAllocMode, setRoomAllocMode] = useState<RoomAllocMode>('select');
  const [linkedRoomId, setLinkedRoomId] = useState('');
  const [arrivalDate, setArrivalDate] = useState(new Date().toISOString().split('T')[0]);
  const [departureDate, setDepartureDate] = useState(
    new Date(Date.now() + 86400000).toISOString().split('T')[0]
  );
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);

  // Extra Person / Friend Sharing States
  const [roomTypesData, setRoomTypesData] = useState<any[]>([]);
  const [customExtraAdultRate, setCustomExtraAdultRate] = useState<number | null>(null);
  const [includeExtraBed, setIncludeExtraBed] = useState<boolean>(false);
  const [extraBedRatePerNight, setExtraBedRatePerNight] = useState<number>(500);
  const [chargeExtraChild, setChargeExtraChild] = useState<boolean>(false);
  const [customExtraChildRate, setCustomExtraChildRate] = useState<number | null>(null);

  // Fetch complete room types metadata + active travel agents
  useEffect(() => {
    if (isOpen) {
      fetch('/api/hotel/room-types')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.data)) {
            setRoomTypesData(data.data);
          }
        })
        .catch(() => {});

      setAgentsLoading(true);
      fetch('/api/hotel/agents')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.data)) {
            setAgentsList(data.data.filter((a: AgentOption) => a.isActive && !a.isBlocked));
          }
        })
        .catch(() => {})
        .finally(() => setAgentsLoading(false));
    }
  }, [isOpen]);

  const selectedAgentObj = useMemo(
    () => agentsList.find((a) => a.id === selectedAgentId) || null,
    [agentsList, selectedAgentId]
  );

  const filteredAgents = useMemo(() => {
    const q = agentSearchQuery.trim().toLowerCase();
    if (!q) return agentsList;
    return agentsList.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.companyName || '').toLowerCase().includes(q) ||
        a.agentCode.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q)
    );
  }, [agentsList, agentSearchQuery]);

  const handleSelectAgent = (agentId: string) => {
    setSelectedAgentId(agentId);
    const ag = agentsList.find((a) => a.id === agentId);
    if (ag) {
      setAgentCommissionRate(Number(ag.commissionRate ?? 10));
    }
  };

  const handleQuickCreateAgent = async () => {
    if (!quickAgentName.trim() || !quickAgentPhone.trim()) {
      toast.error('Agent Name and Phone are required.');
      return;
    }
    setCreatingAgent(true);
    try {
      const res = await fetch('/api/hotel/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: quickAgentName.trim(),
          phone: quickAgentPhone.trim(),
          companyName: quickAgentCompany.trim() || null,
          commissionRate: Number(quickAgentCommission || 10),
          gstNumber: quickAgentGst.trim().toUpperCase() || null,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        const created: AgentOption = {
          ...json.data,
          isActive: true,
          isBlocked: false,
        };
        setAgentsList((prev) => [created, ...prev]);
        setSelectedAgentId(created.id);
        setAgentCommissionRate(Number(created.commissionRate ?? 10));
        setShowQuickAddAgent(false);
        setQuickAgentName('');
        setQuickAgentPhone('');
        setQuickAgentCompany('');
        setQuickAgentGst('');
        toast.success(`Agent "${created.name}" added & selected!`);
      } else {
        toast.error(json.message || 'Failed to create agent.');
      }
    } catch {
      toast.error('Network error while creating agent.');
    } finally {
      setCreatingAgent(false);
    }
  };

  // Multi-room helpers
  const addRoomRow = () => {
    const usedIds = new Set(selectedRooms.map((r) => r.roomId).filter(Boolean));
    const nextAvail = roomsList.find((r) => !usedIds.has(r.id) && r.status !== 'OCCUPIED');
    setSelectedRooms((prev) => [
      ...prev,
      {
        key: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomTypeId: nextAvail?.roomTypeId || prev[0]?.roomTypeId || '',
        roomId: nextAvail?.id || '',
        ratePerNight: nextAvail?.baseRate ?? prev[0]?.ratePerNight ?? 3500,
        adults: 1,
        children: 0,
      },
    ]);
  };

  const removeRoomRow = (key: string) => {
    setSelectedRooms((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const updateRoomRowCategory = (key: string, typeId: string) => {
    setSelectedRooms((prev) => {
      const usedOtherIds = new Set(prev.filter((r) => r.key !== key).map((r) => r.roomId).filter(Boolean));
      const firstAvail = roomsList.find(
        (r) => r.roomTypeId === typeId && r.status !== 'OCCUPIED' && !usedOtherIds.has(r.id)
      );
      return prev.map((row) =>
        row.key === key
          ? {
              ...row,
              roomTypeId: typeId,
              roomId: firstAvail?.id || '',
              ratePerNight: firstAvail?.baseRate ?? row.ratePerNight,
            }
          : row
      );
    });
  };

  const updateRoomRowRoom = (key: string, roomId: string) => {
    const rm = roomsList.find((r) => r.id === roomId);
    setSelectedRooms((prev) =>
      prev.map((row) =>
        row.key === key
          ? {
              ...row,
              roomId,
              roomTypeId: rm?.roomTypeId || row.roomTypeId,
              ratePerNight: rm?.baseRate ?? row.ratePerNight,
            }
          : row
      )
    );
  };

  const updateRoomRowRate = (key: string, rate: number) => {
    setSelectedRooms((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ratePerNight: Math.max(0, rate) } : row))
    );
  };

  // Derived room type list (unique)
  const roomTypeOptions = useMemo(() => {
    const seen = new Set<string>();
    return roomsList.reduce<{ id: string; name: string; baseRate: number; baseOccupancy?: number; extraAdultRate?: number }[]>((acc, r) => {
      if (!seen.has(r.roomTypeId)) {
        seen.add(r.roomTypeId);
        const meta = roomTypesData.find((t) => t.id === r.roomTypeId);
        acc.push({
          id: r.roomTypeId,
          name: r.roomTypeName,
          baseRate: r.baseRate,
          baseOccupancy: meta?.baseOccupancy ?? r.baseOccupancy ?? 2,
          extraAdultRate: meta?.extraAdultRate ?? r.extraAdultRate ?? 500,
        });
      }
      return acc;
    }, []);
  }, [roomsList, roomTypesData]);

  // Active room category details
  const currentRoomType = useMemo(() => {
    const fromCategory = roomTypesData.find((t) => t.id === selectedRoomTypeId);
    if (fromCategory) return fromCategory;
    const selectedRoom = roomsList.find((r) => r.id === selectedRoomId);
    if (selectedRoom?.roomTypeId) {
      const fromRoom = roomTypesData.find((t) => t.id === selectedRoom.roomTypeId);
      if (fromRoom) return fromRoom;
    }
    return null;
  }, [roomTypesData, selectedRoomTypeId, selectedRoomId, roomsList]);

  const baseOccupancy = currentRoomType?.baseOccupancy ?? 2;
  const configuredExtraAdultRate = currentRoomType?.extraAdultRate ?? 500;
  const configuredExtraChildRate = currentRoomType?.extraChildRate ?? 250;

  const effectiveExtraAdultRate = customExtraAdultRate !== null ? customExtraAdultRate : configuredExtraAdultRate;
  const effectiveExtraChildRate = customExtraChildRate !== null ? customExtraChildRate : configuredExtraChildRate;

  const extraAdultsCount = Math.max(0, adults - baseOccupancy);
  const extraChildrenCount = Math.max(0, children);

  // Rooms filtered by selected category
  const roomsForCategory = useMemo(() => {
    if (!selectedRoomTypeId) return roomsList;
    return roomsList.filter(r => r.roomTypeId === selectedRoomTypeId);
  }, [roomsList, selectedRoomTypeId]);

  // Rooms available for upgrade (higher rate than current)
  const upgradeRooms = useMemo(() => {
    const currentRate = roomsList.find(r => r.id === selectedRoomId)?.baseRate || 0;
    return roomsList.filter(r => r.baseRate > currentRate && r.status !== 'OCCUPIED');
  }, [roomsList, selectedRoomId]);

  // Rooms available for replace/link (not current room, not occupied)
  const availableOtherRooms = useMemo(() => {
    return roomsList.filter(r => r.id !== selectedRoomId && r.status !== 'OCCUPIED');
  }, [roomsList, selectedRoomId]);

  // 4. Meal Plan & Complimentary Perks State
  const [mealPlan, setMealPlan] = useState('EP');
  const [addMealToTotal, setAddMealToTotal] = useState(true);

  // Spa & Pool
  const [spaPackageId, setSpaPackageId] = useState('NONE');
  const [poolPackageId, setPoolPackageId] = useState('COMPLIMENTARY');

  // Standard Complimentary Perks (selected by default)
  const [complimentaryPerks, setComplimentaryPerks] = useState<{ [key: string]: boolean }>({
    wifi: true,
    welcomeDrink: true,
    waterBottles: true,
    teaCoffee: true,
    parking: true,
    dailyHousekeeping: true,
  });
  const [customComplimentaryNotes, setCustomComplimentaryNotes] = useState('');

  // 5. Special Guest Offer & Promo (Shows on In-Room Tablet Dashboard)
  const [hasSpecialOffer, setHasSpecialOffer] = useState(false);
  const [selectedOfferPreset, setSelectedOfferPreset] = useState('SPA20');
  const [specialOfferText, setSpecialOfferText] = useState('Flat 20% OFF on Spa Treatments & Massages');
  const [specialOfferCode, setSpecialOfferCode] = useState('SPA20');

  // 6. Payment & Notes State
  const [advanceAmount, setAdvanceAmount] = useState<number>(0);
  const [advancePaymentMode, setAdvancePaymentMode] = useState('CASH');
  const [splitCashAmount, setSplitCashAmount] = useState<number>(0);
  const [splitOnlineAmount, setSplitOnlineAmount] = useState<number>(0);
  const [splitOnlineMethod, setSplitOnlineMethod] = useState<'UPI' | 'CARD' | 'NET_BANKING'>('UPI');
  const [splitOnlineRef, setSplitOnlineRef] = useState<string>('');
  const [guestNotes, setGuestNotes] = useState('');
  const [customTotalOverride, setCustomTotalOverride] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);

  // Initialize or reset dates, room selection and guest info when modal opens
  useEffect(() => {
    if (isOpen && editingBooking) {
      const b = editingBooking;
      setGuestFirstName(b.guest?.firstName || '');
      setGuestLastName(b.guest?.lastName || '');
      setGuestMobile(b.guest?.mobile || '');
      setGuestEmail(b.guest?.email || '');
      if (b.guest?.idType) setIdType(b.guest.idType);
      if (b.guest?.idNumber) setIdNumber(b.guest.idNumber);
      if (b.guest?.address) setGuestAddress(b.guest.address);
      if (b.guest?.nationality) setGuestNationality(b.guest.nationality);
      setGuestNotes(b.addOnNotes || '');
      setAdults(Number(b.adults || 1));
      setChildren(Number(b.children || 0));
      setIncludeExtraBed(Boolean(b.extraBed));
      if (b.companyName || b.gstNumber || b.guest?.companyName || b.guest?.gstNumber) {
        setIsCorporateBooking(true);
        setCompanyName(b.companyName || b.guest?.companyName || '');
        setGstNumber(b.gstNumber || b.guest?.gstNumber || '');
        setBillingAddress(b.billingAddress || b.guest?.billingAddress || '');
      } else {
        setIsCorporateBooking(false);
        setCompanyName('');
        setGstNumber('');
        setBillingAddress('');
      }
      if (b.arrivalDate) setArrivalDate(new Date(b.arrivalDate).toISOString().split('T')[0]);
      if (b.departureDate) setDepartureDate(new Date(b.departureDate).toISOString().split('T')[0]);
      setMealPlan(b.mealPlan === 'RO' ? 'EP' : b.mealPlan || 'EP');
      setAdvanceAmount(Number(b.advanceAmount || 0));
      setCustomTotalOverride(null);
      const firstRoomId = b.assignedRoomId || b.rooms?.[0]?.roomId || b.rooms?.[0]?.room?.id || '';
      if (firstRoomId) setSelectedRoomId(firstRoomId);
      if (b.poolPackage && b.poolPackage !== 'NONE') setPoolPackageId(b.poolPackage);
      if (b.spaPackage && b.spaPackage !== 'NONE') setSpaPackageId(b.spaPackage);
      if (b.specialOffer) {
        setHasSpecialOffer(true);
        setSpecialOfferText(b.specialOffer);
        if (b.offerCode) setSpecialOfferCode(b.offerCode);
      }
      if (Array.isArray(b.rooms) && b.rooms.length > 0) {
        setSelectedRooms(
          b.rooms.map((rr: any, idx: number) => ({
            key: `edit-${idx}-${Date.now()}`,
            roomTypeId: rr.room?.roomTypeId || b.roomTypeId || '',
            roomId: rr.roomId || rr.room?.id || '',
            ratePerNight: Number(rr.ratePerNight || rr.room?.roomType?.baseRate || 0),
            adults: Number(b.adults || 1),
            children: Number(b.children || 0),
          })),
        );
      } else if (b.assignedRoomId || b.roomTypeId) {
        const found = roomsList.find((r) => r.id === b.assignedRoomId);
        setSelectedRooms([
          {
            key: `edit-0-${Date.now()}`,
            roomTypeId: b.roomTypeId || found?.roomTypeId || '',
            roomId: b.assignedRoomId || '',
            ratePerNight: Number(found?.baseRate || b.totalAmount || 0),
            adults: Number(b.adults || 1),
            children: Number(b.children || 0),
          },
        ]);
      }
      return;
    }

    if (isOpen) {
      if (initialGuestData) {
        setGuestFirstName(initialGuestData.firstName || '');
        setGuestLastName(initialGuestData.lastName || '');
        setGuestMobile(initialGuestData.mobile || '');
        setGuestEmail(initialGuestData.email || '');
        if (initialGuestData.idType) setIdType(initialGuestData.idType);
        if (initialGuestData.idNumber) setIdNumber(initialGuestData.idNumber);
        if (initialGuestData.address) setGuestAddress(initialGuestData.address);
        if (initialGuestData.nationality) setGuestNationality(initialGuestData.nationality);
        if (initialGuestData.notes) setGuestNotes(initialGuestData.notes);
        if (initialGuestData.companyName || initialGuestData.gstNumber) {
          setIsCorporateBooking(true);
          if (initialGuestData.companyName) setCompanyName(initialGuestData.companyName);
          if (initialGuestData.gstNumber) setGstNumber(initialGuestData.gstNumber);
          if (initialGuestData.billingAddress) setBillingAddress(initialGuestData.billingAddress);
        }
        if (initialGuestData.id) {
          setSelectedExistingGuest(initialGuestData);
          setCustomerSearchQuery(`${initialGuestData.firstName || ''} ${initialGuestData.lastName || ''}`.trim());
        }
      }

      if (initialArrivalDate) {
        setArrivalDate(initialArrivalDate);
        if (initialDepartureDate) {
          setDepartureDate(initialDepartureDate);
        } else {
          const nextDay = new Date(initialArrivalDate);
          nextDay.setDate(nextDay.getDate() + 1);
          setDepartureDate(nextDay.toISOString().split('T')[0]);
        }
      } else {
        const todayStr = new Date().toISOString().split('T')[0];
        const nextStr = new Date(Date.now() + 86400000).toISOString().split('T')[0];
        setArrivalDate(todayStr);
        setDepartureDate(initialDepartureDate || nextStr);
      }

      if (initialRoomId) {
        const found = roomsList.find((r) => r.id === initialRoomId);
        if (found) {
          setSelectedRoomId(found.id);
          setRatePerNight(found.baseRate || 3500);
        } else {
          const free = firstBookableRoom(roomsList);
          setSelectedRoomId(free?.id || '');
          if (free) setRatePerNight(free.baseRate || 3500);
        }
      } else {
        // Never pre-select an occupied or blocked room for a new booking (E2E-01)
        const first = firstBookableRoom(roomsList);
        setSelectedRoomId(first?.id || '');
        if (first) setRatePerNight(first.baseRate || 3500);
      }

      // ── Auto-fill from OTA / Email Booking + Run Gemini AI ──
      if (initialEmailBooking?.id) {
        setAiFilledFromEmail(false);
        const applyEmailFields = (ebData: {
          guestName?: string | null;
          guestEmail?: string | null;
          guestPhone?: string | null;
          checkIn?: string | null;
          checkOut?: string | null;
          amount?: number | null;
          adults?: number | null;
          children?: number | null;
          mealPlan?: string | null;
          roomCategory?: string | null;
          matchedRoomTypeId?: string | null;
          roomsCount?: number | null;
          specialRequests?: string | null;
          isPrepaid?: boolean | null;
          gstNumber?: string | null;
          companyName?: string | null;
          billingAddress?: string | null;
        }) => {
          if (ebData.guestName) {
            const parts = ebData.guestName.trim().split(/\s+/);
            setGuestFirstName(parts[0] || '');
            setGuestLastName(parts.slice(1).join(' ') || '');
          }
          if (ebData.guestEmail) setGuestEmail(ebData.guestEmail);
          if (ebData.guestPhone) setGuestMobile(ebData.guestPhone);
          if (ebData.checkIn) setArrivalDate(ebData.checkIn);
          if (ebData.checkOut) setDepartureDate(ebData.checkOut);
          if (ebData.adults) setAdults(ebData.adults);
          if (ebData.children !== undefined && ebData.children !== null) setChildren(ebData.children);
          if (ebData.mealPlan) {
            const mp = ebData.mealPlan === 'RO' ? 'EP' : ebData.mealPlan;
            setMealPlan(mp);
          }
          if (ebData.specialRequests) setGuestNotes(ebData.specialRequests);
          if (ebData.amount && Number(ebData.amount) > 0) {
            setCustomTotalOverride(Number(ebData.amount));
            if (ebData.isPrepaid) {
              setAdvanceAmount(Number(ebData.amount));
            }
          }
          if (ebData.gstNumber || ebData.companyName) {
            setIsCorporateBooking(true);
            if (ebData.companyName) setCompanyName(ebData.companyName);
            if (ebData.gstNumber) setGstNumber(ebData.gstNumber);
            if (ebData.billingAddress) setBillingAddress(ebData.billingAddress);
          }

          // Match room category & auto-select 1 or 2+ rooms
          if (roomsList.length > 0) {
            let matchingRooms = roomsList;
            if (ebData.matchedRoomTypeId) {
              const byId = roomsList.filter((r) => r.roomTypeId === ebData.matchedRoomTypeId);
              if (byId.length > 0) matchingRooms = byId;
            } else if (ebData.roomCategory) {
              const cat = ebData.roomCategory.toLowerCase();
              const byName = roomsList.filter(
                (r) =>
                  r.roomTypeName.toLowerCase().includes(cat) ||
                  cat.includes(r.roomTypeName.toLowerCase().replace(/\s+room$/i, '').trim())
              );
              if (byName.length > 0) matchingRooms = byName;
            }
            const availableMatching = matchingRooms.filter((r) => r.status !== 'OCCUPIED');
            const pool = availableMatching.length > 0 ? availableMatching : matchingRooms;
            if (pool[0]) {
              setSelectedRoomId(pool[0].id);
              setSelectedRoomTypeId(pool[0].roomTypeId);
              setRatePerNight(pool[0].baseRate || 3500);
            }
            if ((ebData.roomsCount || 1) >= 2 && pool[1]) {
              setRoomAllocMode('link');
              setLinkedRoomId(pool[1].id);
            }
          }
        };

        applyEmailFields(initialEmailBooking);

        setAiReadingEmail(true);
        fetch('/api/hotel/email-bookings/ai-parse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emailBookingId: initialEmailBooking.id }),
        })
          .then((r) => r.json())
          .then((json) => {
            if (json.success && json.data) {
              const ai = json.data;
              applyEmailFields({
                guestName: ai.guestName,
                guestEmail: ai.guestEmail,
                guestPhone: ai.guestPhone,
                checkIn: ai.checkInIso,
                checkOut: ai.checkOutIso,
                amount: ai.amount ?? ai.grossAmount,
                adults: ai.adults,
                children: ai.children,
                mealPlan: ai.mealPlan,
                roomCategory: ai.roomCategory,
                matchedRoomTypeId: ai.matchedRoomTypeId,
                roomsCount: ai.roomsCount,
                specialRequests: ai.specialRequests,
                isPrepaid: ai.isPrepaid,
                gstNumber: ai.gstNumber,
                companyName: ai.companyName,
                billingAddress: ai.billingAddress,
              });
              if (ai.usedAi) setAiFilledFromEmail(true);
            }
          })
          .catch(() => {})
          .finally(() => setAiReadingEmail(false));
      }
    }
  }, [isOpen, initialArrivalDate, initialDepartureDate, initialRoomId, roomsList, initialGuestData, initialEmailBooking]);

  // Update room rate when room selection changes
  const handleRoomChange = (rId: string) => {
    setSelectedRoomId(rId);
    const room = roomsList.find((r) => r.id === rId);
    if (room) {
      if (room.baseRate) setRatePerNight(room.baseRate);
      setSelectedRoomTypeId(room.roomTypeId);
    }
  };

  // Handle room category change → auto-select first room in that category
  const handleCategoryChange = (typeId: string) => {
    setSelectedRoomTypeId(typeId);
    const firstRoom = roomsList.find(r => r.roomTypeId === typeId && r.status !== 'OCCUPIED');
    if (firstRoom) {
      setSelectedRoomId(firstRoom.id);
      setRatePerNight(firstRoom.baseRate);
    } else {
      setSelectedRoomId('');
    }
  };

  // Apply upgrade
  const handleApplyUpgrade = (rId: string) => {
    const room = roomsList.find(r => r.id === rId);
    if (room) {
      setSelectedRoomId(room.id);
      setSelectedRoomTypeId(room.roomTypeId);
      setRatePerNight(room.baseRate);
      setRoomAllocMode('select');
    }
  };

  // Apply replace
  const handleApplyReplace = (rId: string) => {
    const room = roomsList.find(r => r.id === rId);
    if (room) {
      setSelectedRoomId(room.id);
      setSelectedRoomTypeId(room.roomTypeId);
      setRatePerNight(room.baseRate);
      setRoomAllocMode('select');
    }
  };

  // ── Stay Duration & Financial Calculations ─────────────────────────────────
  const { nights, arrivalFormatted, departureFormatted, daysCount } = useMemo(() => {
    const arr = new Date(arrivalDate);
    const dep = new Date(departureDate);
    const diffTime = dep.getTime() - arr.getTime();
    const calculatedNights = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)));

    const arrFmt = isNaN(arr.getTime())
      ? arrivalDate
      : arr.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    const depFmt = isNaN(dep.getTime())
      ? departureDate
      : dep.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });

    return {
      nights: calculatedNights,
      arrivalFormatted: arrFmt,
      departureFormatted: depFmt,
      daysCount: calculatedNights + 1,
    };
  }, [arrivalDate, departureDate]);

  // Quick Nights Setter Helper
  const setQuickStayDuration = (numNights: number) => {
    if (!arrivalDate) return;
    const d = new Date(arrivalDate);
    d.setDate(d.getDate() + numNights);
    setDepartureDate(d.toISOString().split('T')[0]);
  };

  const dynamicMealPlans = useMemo(() => {
    return MEAL_PLANS.map((m) => ({
      ...m,
      costPerPersonPerNight:
        customMealRates[m.id] !== undefined
          ? customMealRates[m.id]
          : (mealPlanRates[m.id] ?? m.costPerPersonPerNight),
    }));
  }, [mealPlanRates, customMealRates]);

  // Meal Plan Cost Calculation
  const selectedMealPlanObj = useMemo(() => {
    return dynamicMealPlans.find((m) => m.id === mealPlan || (mealPlan === 'RO' && m.id === 'EP')) || dynamicMealPlans[0];
  }, [mealPlan, dynamicMealPlans]);

  const mealPlanTotalCost = useMemo(() => {
    if (!addMealToTotal) return 0;
    return (selectedMealPlanObj?.costPerPersonPerNight || 0) * adults * nights;
  }, [addMealToTotal, selectedMealPlanObj, adults, nights]);

  // Spa Package Cost Calculation
  const selectedSpaObj = useMemo(() => {
    return SPA_PACKAGES.find((s) => s.id === spaPackageId) || SPA_PACKAGES[0];
  }, [spaPackageId]);

  // Pool Package Cost Calculation
  const selectedPoolObj = useMemo(() => {
    return POOL_OPTIONS.find((p) => p.id === poolPackageId) || POOL_OPTIONS[0];
  }, [poolPackageId]);

  // Total Room Tariff (summed across ALL selected rooms)
  const roomTariffSubtotal = useMemo(() => {
    const roomsSum = selectedRooms.reduce((sum, r) => sum + (Number(r.ratePerNight) || 0) * nights, 0);
    if (roomAllocMode === 'link' && linkedRoomId && !selectedRooms.some((r) => r.roomId === linkedRoomId)) {
      const linkedRm = roomsList.find((r) => r.id === linkedRoomId);
      return roomsSum + (linkedRm?.baseRate || 0) * nights;
    }
    return roomsSum;
  }, [selectedRooms, nights, roomAllocMode, linkedRoomId, roomsList]);

  // Extra Person / Friend Sharing Charges Calculation
  const extraAdultChargeTotal = useMemo(() => {
    return extraAdultsCount * effectiveExtraAdultRate * nights;
  }, [extraAdultsCount, effectiveExtraAdultRate, nights]);

  const extraBedChargeTotal = useMemo(() => {
    return includeExtraBed ? extraBedRatePerNight * nights : 0;
  }, [includeExtraBed, extraBedRatePerNight, nights]);

  const extraChildChargeTotal = useMemo(() => {
    return (chargeExtraChild && extraChildrenCount > 0) ? extraChildrenCount * effectiveExtraChildRate * nights : 0;
  }, [chargeExtraChild, extraChildrenCount, effectiveExtraChildRate, nights]);

  const totalExtraSharingCharges = useMemo(() => {
    return extraAdultChargeTotal + extraBedChargeTotal + extraChildChargeTotal;
  }, [extraAdultChargeTotal, extraBedChargeTotal, extraChildChargeTotal]);

  // Grand Total Calculation
  const computedGrandTotal = useMemo(() => {
    if (customTotalOverride !== null && customTotalOverride >= 0) {
      return customTotalOverride;
    }
    return (
      roomTariffSubtotal +
      extraAdultChargeTotal +
      extraBedChargeTotal +
      extraChildChargeTotal +
      mealPlanTotalCost +
      (selectedSpaObj?.price || 0) +
      (selectedPoolObj?.price || 0)
    );
  }, [roomTariffSubtotal, extraAdultChargeTotal, extraBedChargeTotal, extraChildChargeTotal, mealPlanTotalCost, selectedSpaObj, selectedPoolObj, customTotalOverride]);

  // Net Balance Due
  const balanceDue = useMemo(() => {
    return Math.max(0, computedGrandTotal - (advanceAmount || 0));
  }, [computedGrandTotal, advanceAmount]);

  // Handle Document Upload (convert to base64 DataURL for storage)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      alert('File size exceeds 5MB limit. Please upload a smaller image or document.');
      return;
    }

    setDocumentFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setDocumentUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Toggle complimentary perks
  const togglePerk = (key: string) => {
    setComplimentaryPerks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Quick Advance Setter
  const setQuickAdvance = (percentage: number) => {
    let target = 0;
    if (percentage === 0) {
      target = 0;
    } else if (percentage === 50) {
      target = Math.round(computedGrandTotal * 0.5);
    } else if (percentage === 100) {
      target = computedGrandTotal;
    }
    setAdvanceAmount(target);
    if (advancePaymentMode === 'SPLIT') {
      const half = Math.round(target / 2);
      setSplitCashAmount(half);
      setSplitOnlineAmount(target - half);
    }
  };

  // Agent Commission Amount (calculated on Grand Total)
  const agentCommissionAmount = useMemo(() => {
    if (bookingSource !== 'AGENT' || !selectedAgentId) return 0;
    return Math.round((computedGrandTotal * (Number(agentCommissionRate) || 0)) / 100);
  }, [bookingSource, selectedAgentId, computedGrandTotal, agentCommissionRate]);

  if (!isOpen) return null;

  // Form Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bookingSource === 'AGENT' && !selectedAgentId) {
      toast.error('Please select a Travel Agent or switch to Direct Booking.');
      scrollToSection('guest');
      return;
    }
    if (!guestFirstName.trim()) {
      alert('Please enter guest first name.');
      scrollToSection('guest');
      return;
    }
    if (!initialEmailBooking?.id && !guestMobile.trim()) {
      alert('Please enter guest mobile number.');
      scrollToSection('guest');
      return;
    }
    if (isCorporateBooking && gstNumber.trim()) {
      const gstCheck = validateGstin(gstNumber);
      if (!gstCheck.valid) {
        toast.error(gstCheck.error || 'Invalid Recipient GSTIN');
        scrollToSection('gst');
        return;
      }
    }

    setSubmitting(true);
    try {
      const selectedRoom = roomsList.find((r) => r.id === selectedRoomId) || roomsList[0];

      // Build consolidated add-on & complimentary notes
      const perksList = Object.entries(complimentaryPerks)
        .filter(([, active]) => active)
        .map(([k]) => {
          switch (k) {
            case 'wifi':
              return 'Free High-Speed Wi-Fi';
            case 'welcomeDrink':
              return 'Welcome Drink on Arrival';
            case 'waterBottles':
              return '2 Packaged Drinking Water Bottles Daily';
            case 'teaCoffee':
              return 'In-room Tea/Coffee Maker Station';
            case 'parking':
              return 'Free Guest Parking';
            case 'dailyHousekeeping':
              return 'Daily Housekeeping';
            default:
              return k;
          }
        });

      const onlineMethodLabel =
        splitOnlineMethod === 'UPI'
          ? 'UPI / QR'
          : splitOnlineMethod === 'CARD'
          ? 'Card'
          : 'Net Banking';

      const advanceNote =
        advanceAmount > 0
          ? advancePaymentMode === 'SPLIT'
            ? `Advance Paid: ₹${advanceAmount.toLocaleString('en-IN')} (Split: ₹${splitCashAmount.toLocaleString('en-IN')} Cash + ₹${splitOnlineAmount.toLocaleString('en-IN')} Online via ${onlineMethodLabel}${splitOnlineRef.trim() ? ` [Ref: ${splitOnlineRef.trim()}]` : ''})`
            : `Advance Paid: ₹${advanceAmount.toLocaleString('en-IN')} via ${advancePaymentMode}`
          : '';

      const validGroupMembers = isGroupBooking
        ? groupMembers.filter((m) => m.name.trim() || m.idNumber.trim())
        : [];
      const groupNote = isGroupBooking
        ? [
            `[GROUP BOOKING${groupName.trim() ? `: ${groupName.trim()}` : ''}]`,
            validGroupMembers.length > 0
              ? `Members (${validGroupMembers.length}): ${validGroupMembers
                  .map(
                    (m, idx) =>
                      `${idx + 1}. ${m.name.trim() || 'Guest'} (${m.idType}: ${m.idNumber.trim() || 'Pending'}${
                        m.phone.trim() ? `, Ph: ${m.phone.trim()}` : ''
                      }${m.roomLabel.trim() ? `, Rm: ${m.roomLabel.trim()}` : ''})`
                  )
                  .join('; ')}`
              : '',
          ]
            .filter(Boolean)
            .join(' ')
        : '';

      const fullNotes = [
        guestNotes.trim() ? `Requests: ${guestNotes.trim()}` : '',
        groupNote,
        perksList.length > 0 ? `Complimentary: ${perksList.join(', ')}` : '',
        customComplimentaryNotes.trim() ? `Special Perks: ${customComplimentaryNotes.trim()}` : '',
        advanceNote,
      ]
        .filter(Boolean)
        .join(' | ');

      const roomsPayload = [
        ...selectedRooms.map((r) => ({
          roomId: r.roomId || null,
          roomTypeId: r.roomTypeId || selectedRoom?.roomTypeId,
          ratePerNight: Number(r.ratePerNight) || 0,
          adults: Number(r.adults || 1),
          children: Number(r.children || 0),
        })),
        ...(roomAllocMode === 'link' && linkedRoomId && !selectedRooms.some((r) => r.roomId === linkedRoomId)
          ? [
              {
                roomId: linkedRoomId,
                roomTypeId: roomsList.find((rm) => rm.id === linkedRoomId)?.roomTypeId || selectedRoom?.roomTypeId,
                ratePerNight: roomsList.find((rm) => rm.id === linkedRoomId)?.baseRate || ratePerNight,
                adults: 1,
                children: 0,
              },
            ]
          : []),
      ];

      const payload = {
        guestId: selectedExistingGuest?.id || undefined,
        guestFirstName: guestFirstName.trim(),
        firstName: guestFirstName.trim(),
        guestLastName: guestLastName.trim(),
        lastName: guestLastName.trim(),
        guestMobile: guestMobile.trim(),
        mobile: guestMobile.trim(),
        guestEmail: guestEmail.trim(),
        email: guestEmail.trim(),
        guestAddress: guestAddress.trim(),
        address: guestAddress.trim(),
        guestNationality: guestNationality || 'Indian',
        nationality: guestNationality || 'Indian',
        idType: idType || 'Aadhaar Card',
        idNumber: idNumber.trim(),
        documentUrl: documentUrl || '',
        assignedRoomId: selectedRooms[0]?.roomId || selectedRoom?.id || null,
        linkedRoomId: roomAllocMode === 'link' && linkedRoomId ? linkedRoomId : null,
        rooms: roomsPayload,
        roomTypeId: selectedRooms[0]?.roomTypeId || selectedRoom?.roomTypeId,
        ratePerNight: selectedRooms[0]?.ratePerNight ?? ratePerNight,
        agentData:
          bookingSource === 'AGENT' && selectedAgentId
            ? {
                agentId: selectedAgentId,
                commissionRate: Number(agentCommissionRate || 0),
                commissionAmount: agentCommissionAmount,
                voucherNo: agentVoucherNo.trim() || null,
                billingMode: agentBillingMode,
              }
            : null,
        arrivalDate,
        departureDate,
        adults: Number(adults || 1),
        children: Number(children || 0),
        extraAdults: extraAdultsCount,
        extraAdultCharge: extraAdultChargeTotal,
        extraChildren: extraChildrenCount,
        extraChildCharge: extraChildChargeTotal,
        extraBed: includeExtraBed,
        extraBedCharge: extraBedChargeTotal,
        mealPlan: mealPlan === 'RO' ? 'EP' : mealPlan,
        spaPackage: selectedSpaObj?.id || 'NONE',
        spaPackageCost: selectedSpaObj?.price || 0,
        poolAccess: poolPackageId !== 'NONE',
        poolPackage: selectedPoolObj?.id || 'NONE',
        poolPassCost: selectedPoolObj?.price || 0,
        totalAmount: computedGrandTotal,
        advanceAmount: Number(advanceAmount || 0),
        dueAmount: balanceDue,
        addOnNotes: fullNotes,
        specialOffer: hasSpecialOffer && specialOfferText.trim() ? specialOfferText.trim() : null,
        offerCode: hasSpecialOffer && specialOfferCode.trim() ? specialOfferCode.trim().toUpperCase() : null,
        gstNumber: isCorporateBooking && gstNumber.trim() ? gstNumber.trim().toUpperCase() : null,
        companyName: isCorporateBooking && companyName.trim() ? companyName.trim() : null,
        billingAddress: isCorporateBooking && billingAddress.trim() ? billingAddress.trim() : null,
      };

      let res: Response;
      if (initialEmailBooking?.id) {
        const assignedRoomIds = [
          ...selectedRooms.map((r) => r.roomId).filter(Boolean),
          roomAllocMode === 'link' && linkedRoomId ? linkedRoomId : '',
        ].filter(Boolean) as string[];

        res = await fetch('/api/hotel/email-bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            emailBookingId: initialEmailBooking.id,
            action: 'IMPORT',
            guestName: `${guestFirstName.trim()} ${guestLastName.trim()}`.trim(),
            guestEmail: guestEmail.trim(),
            guestPhone: guestMobile.trim(),
            checkIn: arrivalDate,
            checkOut: departureDate,
            amount: computedGrandTotal,
            advanceAmount: Number(advanceAmount || 0),
            roomTypeId: selectedRoom?.roomTypeId,
            assignedRoomId: assignedRoomIds[0] || null,
            assignedRoomIds,
            adults: Number(adults || 1),
            children: Number(children || 0),
            mealPlan: mealPlan === 'EP' ? 'RO' : mealPlan,
            poolAccess: poolPackageId !== 'NONE',
            poolPackage: selectedPoolObj?.id || 'NONE',
            poolPassCost: selectedPoolObj?.price || 0,
            spaPackage: selectedSpaObj?.id || 'NONE',
            spaPackageCost: selectedSpaObj?.price || 0,
            addOnNotes: fullNotes,
            gstNumber: isCorporateBooking && gstNumber.trim() ? gstNumber.trim().toUpperCase() : null,
            companyName: isCorporateBooking && companyName.trim() ? companyName.trim() : null,
            billingAddress: isCorporateBooking && billingAddress.trim() ? billingAddress.trim() : null,
          }),
        });
      } else if (editingBooking?.id) {
        res = await fetch('/api/hotel/bookings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingBooking.id,
            ...payload,
            totalAmount: computedGrandTotal,
            advanceAmount: Number(advanceAmount || 0),
            dueAmount: Math.max(0, computedGrandTotal - Number(advanceAmount || 0)),
          }),
        });
      } else {
        res = await fetch('/api/hotel/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json();
      if (data.success) {
        if (initialEmailBooking?.id && data.message) {
          toast.success(data.message);
        }
        onCreated();
        onClose();
        // Reset state
        setSelectedExistingGuest(null);
        setCustomerSearchQuery('');
        setCustomerSearchResults([]);
        setShowCustomerDropdown(false);
        setGuestFirstName('');
        setGuestLastName('');
        setGuestMobile('');
        setGuestEmail('');
        setGuestAddress('');
        setIdNumber('');
        setDocumentUrl('');
        setDocumentFileName('');
        setCompanyName('');
        setGstNumber('');
        setBillingAddress('');
        setIsCorporateBooking(false);
        setGuestNotes('');
        setCustomComplimentaryNotes('');
        setHasSpecialOffer(false);
        setSelectedOfferPreset('SPA20');
        setSpecialOfferText('Flat 20% OFF on Spa Treatments & Massages');
        setSpecialOfferCode('SPA20');
        setAdvanceAmount(0);
        setAdvancePaymentMode('CASH');
        setSplitCashAmount(0);
        setSplitOnlineAmount(0);
        setSplitOnlineRef('');
        setSplitOnlineMethod('UPI');
        setCustomTotalOverride(null);
        setLinkedRoomId('');
        setRoomAllocMode('select');
        setBookingSource('DIRECT');
        setSelectedAgentId('');
        setAgentVoucherNo('');
        setAgentBillingMode('GUEST_PAYS');
        setShowQuickAddAgent(false);
        setSelectedRooms([
          {
            key: 'room-1',
            roomTypeId: roomsList[0]?.roomTypeId || '',
            roomId: roomsList[0]?.id || '',
            ratePerNight: roomsList[0]?.baseRate || 3500,
            adults: 1,
            children: 0,
          },
        ]);
      } else {
        const msg = data.message || data.error || 'Error saving reservation in database.';
        toast.error(msg);
      }
    } catch (err) {
      console.error(err);
      toast.error('Network error communicating with hotel reservation system.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;
  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in overflow-y-auto">
      <div className="bg-[#0f172a] rounded-none sm:rounded-2xl max-w-6xl w-full h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[94vh] my-auto flex flex-col shadow-2xl border-0 sm:border sm:border-slate-800 text-white overflow-hidden relative">
        {/* ── Modal Header ── */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-900/80 sm:bg-slate-900/70">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#00b894] to-emerald-400 flex items-center justify-center shadow-lg shadow-[#00b894]/20 shrink-0">
              <BedDouble className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-lg font-bold text-white tracking-tight truncate">
                  Front Desk Real Reservation
                </h2>
                <span className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Live Front Desk
                </span>
              </div>
              <p className="hidden sm:block text-xs text-slate-400">
                Complete guest registration with ID proof KYC, corporate GST, meal plans, spa perks & stay duration.
              </p>
              <p className="sm:hidden text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                Live Front Desk • Guest Registration
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white hover:bg-slate-800 transition-colors p-1.5 rounded-xl shrink-0 cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Section Quick Navigation Pills ── */}
        <div className="px-3 sm:px-6 py-2 sm:py-2.5 bg-slate-900/40 border-b border-slate-800/80 flex items-center gap-2 overflow-x-auto shrink-0 no-scrollbar">
          <button
            type="button"
            onClick={() => scrollToSection('guest')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'guest'
                ? 'bg-[#00b894] text-white shadow-xs'
                : 'text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>1. Guest & ID Proof</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('gst')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'gst'
                ? 'bg-[#00b894] text-white shadow-xs'
                : isCorporateBooking
                ? 'text-sky-300 bg-sky-500/10 border border-sky-500/30'
                : 'text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>2. Corporate & GST {isCorporateBooking ? '(Active)' : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('stay')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'stay'
                ? 'bg-[#00b894] text-white shadow-xs'
                : 'text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>3. Room & Stay ({nights}N)</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('meals')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'meals'
                ? 'bg-[#00b894] text-white shadow-xs'
                : 'text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            <span>4. Meal Plan & Spa</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('offers')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'offers'
                ? 'bg-amber-500 text-white shadow-xs'
                : hasSpecialOffer
                ? 'text-amber-300 bg-amber-500/10 border border-amber-500/30'
                : 'text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>5. Special Guest Offer {hasSpecialOffer ? '(Active 🎁)' : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('billing')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'billing'
                ? 'bg-[#00b894] text-white shadow-xs'
                : 'text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>6. Billing & Advance</span>
          </button>
        </div>

        {/* ── Scrollable Form Body + Live Summary Sidebar ── */}
        <form
          ref={formRef}
          onScroll={handleFormScroll}
          onSubmit={handleSubmit}
          className="flex-1 flex flex-col lg:flex-row overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-6 scroll-smooth">
          {initialEmailBooking?.id && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-950/70 via-slate-900 to-cyan-950/60 border border-cyan-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
                  {aiReadingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">
                      {initialEmailBooking.source || 'OTA / Email'} Reservation
                    </span>
                    {aiReadingEmail ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 animate-pulse">
                        Gemini AI reading email...
                      </span>
                    ) : aiFilledFromEmail ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        ✨ Gemini AI Auto-Filled
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    All details from the email have been filled into your standard booking form. Verify room(s) &amp; confirm.
                  </p>
                </div>
              </div>
            </div>
          )}
          {/* ══════════════════════════════════════════════════════════════════
              SECTION 0: BOOKING SOURCE & TRAVEL AGENT (OPTIONAL)
             ══════════════════════════════════════════════════════════════════ */}
          <div className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                  Booking Source (Direct / Travel Agent)
                </h3>
              </div>
              <span className="text-[10.5px] sm:text-[11px] text-slate-400">
                Agent booking par bhi niche Guest KYC fill kar sakte hain
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setBookingSource('DIRECT')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                  bookingSource === 'DIRECT'
                    ? 'bg-[#00b894]/15 border-[#00b894] text-white shadow-sm'
                    : 'bg-slate-800/40 border-slate-700/70 text-slate-400 hover:text-white hover:border-slate-600'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${bookingSource === 'DIRECT' ? 'bg-[#00b894] text-white' : 'bg-slate-800 text-slate-400'}`}>
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold">Direct / Walk-in Guest</div>
                  <div className="text-[10px] text-slate-400">No travel agent commission</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setBookingSource('AGENT')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                  bookingSource === 'AGENT'
                    ? 'bg-amber-500/15 border-amber-500 text-white shadow-sm'
                    : 'bg-slate-800/40 border-slate-700/70 text-slate-400 hover:text-white hover:border-slate-600'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${bookingSource === 'AGENT' ? 'bg-amber-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                  <Briefcase className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold">Travel Agent Booking</div>
                  <div className="text-[10px] text-slate-400">Link agent, commission &amp; voucher</div>
                </div>
              </button>
            </div>

            {bookingSource === 'AGENT' && (
              <div className="p-4 rounded-xl bg-amber-950/15 border border-amber-500/30 space-y-4 animate-in fade-in">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <BadgePercent className="w-4 h-4" />
                    Select Travel Agent / Tour Operator
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickAddAgent((v) => !v)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{showQuickAddAgent ? 'Close Quick Add' : '+ Quick Add New Agent'}</span>
                  </button>
                </div>

                {showQuickAddAgent && (
                  <div className="p-3.5 rounded-xl bg-slate-900/90 border border-amber-500/40 space-y-3">
                    <div className="text-xs font-bold text-white">Register New Travel Agent</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={quickAgentName}
                        onChange={(e) => setQuickAgentName(e.target.value)}
                        placeholder="Agent Name *"
                        className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <input
                        type="tel"
                        value={quickAgentPhone}
                        onChange={(e) => setQuickAgentPhone(e.target.value)}
                        placeholder="Phone Number *"
                        className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <input
                        type="text"
                        value={quickAgentCompany}
                        onChange={(e) => setQuickAgentCompany(e.target.value)}
                        placeholder="Agency / Company Name"
                        className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <input
                        type="number"
                        min="0"
                        max="50"
                        step="0.5"
                        value={quickAgentCommission}
                        onChange={(e) => setQuickAgentCommission(Math.max(0, Number(e.target.value)))}
                        placeholder="Commission %"
                        className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <input
                        type="text"
                        value={quickAgentGst}
                        onChange={(e) => setQuickAgentGst(e.target.value.toUpperCase())}
                        placeholder="Agent GSTIN (Optional)"
                        className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white uppercase focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        disabled={creatingAgent}
                        onClick={handleQuickCreateAgent}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg px-3 py-1.5 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {creatingAgent ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        <span>Save &amp; Select Agent</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Search &amp; Select Agent *
                    </label>
                    <input
                      type="text"
                      value={agentSearchQuery}
                      onChange={(e) => setAgentSearchQuery(e.target.value)}
                      placeholder="Filter agent by name, code or phone..."
                      className="w-full mb-1.5 bg-[#0b1120] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                    <select
                      value={selectedAgentId}
                      onChange={(e) => handleSelectAgent(e.target.value)}
                      className="w-full bg-[#1e293b]/80 border border-amber-500/40 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="" className="bg-slate-900">
                        {agentsLoading ? 'Loading agents...' : '— Choose Travel Agent —'}
                      </option>
                      {filteredAgents.map((ag) => (
                        <option key={ag.id} value={ag.id} className="bg-slate-900 text-white">
                          {ag.name} {ag.companyName ? `(${ag.companyName})` : ''} · {ag.agentCode} · {ag.commissionRate}%
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Commission (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="50"
                        step="0.5"
                        value={agentCommissionRate}
                        onChange={(e) => setAgentCommissionRate(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-[#1e293b]/80 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <span className="text-[10px] text-amber-300 mt-1 block font-semibold">
                        Est. Comm: ₹{agentCommissionAmount.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Agent Voucher / Ref #
                      </label>
                      <input
                        type="text"
                        value={agentVoucherNo}
                        onChange={(e) => setAgentVoucherNo(e.target.value)}
                        placeholder="e.g. VCH-9021"
                        className="w-full bg-[#1e293b]/80 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">Payment Mode:</span>
                    <button
                      type="button"
                      onClick={() => setAgentBillingMode('GUEST_PAYS')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        agentBillingMode === 'GUEST_PAYS'
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      Guest Pays at Hotel
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgentBillingMode('BILL_TO_AGENT')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        agentBillingMode === 'BILL_TO_AGENT'
                          ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      Bill to Agent (BTC)
                    </button>
                  </div>

                  {selectedAgentObj && (selectedAgentObj.gstNumber || selectedAgentObj.companyName) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCorporateBooking(true);
                        if (selectedAgentObj.companyName) setCompanyName(selectedAgentObj.companyName);
                        if (selectedAgentObj.gstNumber) setGstNumber(selectedAgentObj.gstNumber);
                        if (selectedAgentObj.address) setBillingAddress(selectedAgentObj.address);
                        toast.success('Agent GST & Company details copied to Section 2!');
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 cursor-pointer"
                    >
                      Use Agent GST for B2B Invoice
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 1: GUEST DETAILS & ID PROOF (KYC)
             ══════════════════════════════════════════════════════════════════ */}
          <div
            id="section-guest"
            className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3.5 sm:space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00b894] shrink-0" />
                <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                  Guest Information & ID Proof (Government KYC)
                </h3>
              </div>
              <span className="text-[10.5px] sm:text-[11px] text-slate-400">Mandatory for Hotel Police GRC</span>
            </div>

            {/* ── Returning Guest Search & Fast Select ── */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-indigo-950/40 via-slate-900/60 to-purple-950/30 border border-indigo-500/40 relative">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shrink-0">
                    <UserCheck size={13} />
                  </div>
                  <div>
                    <span className="text-xs font-black text-white tracking-wide">
                      Select Existing Customer / Returning Guest:
                    </span>
                    <span className="text-[10px] text-indigo-300/80 ml-2 font-medium hidden sm:inline">
                      (Type mobile number or name to search &amp; auto-fill)
                    </span>
                  </div>
                </div>
                {selectedExistingGuest && (
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                    <CheckCircle2 size={11} /> Returning Customer
                  </span>
                )}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={customerSearchQuery}
                  onChange={(e) => {
                    setCustomerSearchQuery(e.target.value);
                    handleCustomerSearch(e.target.value);
                  }}
                  onFocus={() => {
                    if (customerSearchResults.length > 0) setShowCustomerDropdown(true);
                  }}
                  placeholder="Type mobile number (e.g. 9876543210) or guest name to auto-fill..."
                  className="w-full bg-[#0b1120] border border-indigo-500/40 focus:border-indigo-400 rounded-xl pl-9 pr-8 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 placeholder:text-slate-500 font-medium"
                />
                {customerSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerSearchQuery('');
                      setCustomerSearchResults([]);
                      setShowCustomerDropdown(false);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                )}
                {isSearchingCustomer && (
                  <div className="absolute right-8 top-1/2 -translate-y-1/2">
                    <Loader2 size={13} className="animate-spin text-indigo-400" />
                  </div>
                )}
              </div>

              {/* Returning Customer Autocomplete Dropdown */}
              {showCustomerDropdown && customerSearchResults.length > 0 && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowCustomerDropdown(false)}
                  />
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#090d19] border-2 border-indigo-500/60 rounded-2xl shadow-2xl z-50 overflow-hidden divide-y divide-slate-800 animate-in fade-in slide-in-from-top-2 duration-150 max-h-72 overflow-y-auto ring-1 ring-white/10">
                    <div className="px-3.5 py-1.5 bg-indigo-950/60 text-[10px] font-bold text-indigo-300 uppercase tracking-wider flex items-center justify-between">
                      <span>Found {customerSearchResults.length} Existing Guest{customerSearchResults.length === 1 ? '' : 's'}</span>
                      <span className="text-slate-400 font-normal">Click to auto-fill details</span>
                    </div>

                    {customerSearchResults.map((guest: any) => {
                      const fullName = `${guest.firstName} ${guest.lastName || ''}`.trim();
                      const staysCount = guest.reservations?.length || 0;
                      return (
                        <div
                          key={guest.id}
                          onClick={() => handleSelectCustomer(guest)}
                          className="p-3 hover:bg-indigo-600/20 cursor-pointer transition-colors flex items-center justify-between gap-3 group"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-white group-hover:text-indigo-200 truncate">
                                {fullName}
                              </span>
                              {guest.segment === 'VIP' && (
                                <span className="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 py-0.2 rounded font-black">
                                  👑 VIP
                                </span>
                              )}
                              {staysCount > 0 && (
                                <span className="text-[9.5px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded font-bold">
                                  {staysCount} {staysCount === 1 ? 'Stay' : 'Stays'}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 mt-0.5">
                              {guest.mobile && (
                                <span className="text-indigo-300 font-medium flex items-center gap-1">
                                  <Phone size={10} />
                                  {guest.mobile}
                                </span>
                              )}
                              {guest.email && (
                                <span className="truncate flex items-center gap-1 text-slate-400">
                                  <Mail size={10} />
                                  {guest.email}
                                </span>
                              )}
                              {guest.idNumber && (
                                <span className="text-slate-500">
                                  {guest.idType || 'ID'}: {guest.idNumber}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold group-hover:bg-indigo-500 shrink-0 flex items-center gap-1 shadow-sm"
                          >
                            <span>Auto-Fill</span>
                            <ChevronRight size={11} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Selected Customer Notification Banner */}
              {selectedExistingGuest && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-center justify-between gap-2 text-xs animate-in fade-in">
                  <div className="flex items-center gap-2 truncate">
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                    <span className="text-emerald-200 font-bold truncate">
                      Profile Auto-Filled: <span className="text-white font-black">{selectedExistingGuest.firstName} {selectedExistingGuest.lastName || ''}</span> ({selectedExistingGuest.mobile || 'No Phone'})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearCustomer}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/30 font-bold shrink-0 transition-all"
                  >
                    Clear / New Guest
                  </button>
                </div>
              )}
            </div>

            {/* Name & Contact Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  First Name <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={guestFirstName}
                    onChange={(e) => setGuestFirstName(e.target.value)}
                    placeholder="e.g. Rahul"
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Last Name
                </label>
                <input
                  type="text"
                  value={guestLastName}
                  onChange={(e) => setGuestLastName(e.target.value)}
                  placeholder="e.g. Sharma"
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Mobile Number <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    required
                    value={guestMobile}
                    onChange={(e) => setGuestMobile(e.target.value)}
                    placeholder="e.g. +91 9876543210"
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="rahul@example.com"
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>

            {/* ID Proof KYC Fields */}
            <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  ID Proof Document Type
                </label>
                <select
                  value={idType}
                  onChange={(e) => setIdType(e.target.value)}
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                >
                  {ID_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-slate-900 text-white">
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  ID Document Number
                </label>
                <input
                  type="text"
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  placeholder="e.g. 5432 1098 7654 (Aadhaar / Passport No)"
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Attach Photo / Scan (Optional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-[38px] bg-[#1e293b]/70 hover:bg-[#1e293b] border border-dashed border-slate-600 hover:border-slate-500 rounded-xl px-3 text-xs text-slate-300 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#00b894]" />
                  <span className="truncate">
                    {documentFileName ? `✓ ${documentFileName}` : 'Upload ID Proof Scan'}
                  </span>
                </button>
              </div>
            </div>

            {/* Group Booking Section (Add Multiple Guest Names & ID Proofs) */}
            <div className="p-3.5 rounded-2xl bg-[#1e293b]/40 border border-indigo-500/30 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-indigo-400 shrink-0" />
                  <div>
                    <p className="text-xs font-black text-white">Group Booking (Multiple Guests &amp; IDs)</p>
                    <p className="text-[11px] text-slate-400">
                      Enable for agent/family/corporate group bookings to enter all guest names &amp; ID proofs
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={isGroupBooking}
                  onChange={(e) => setIsGroupBooking(e.target.checked)}
                  className="w-4 h-4 accent-indigo-500 shrink-0"
                />
              </label>

              {isGroupBooking && (
                <div className="space-y-3 pt-2 border-t border-slate-700/60">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Group / Tour / Company Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="e.g. Sharma Family Tour / ABC Corp Group"
                      className="w-full bg-[#0f172a] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-indigo-300">
                          Group Members ({groupMembers.length})
                        </span>
                        {(() => {
                          const counts: Record<string, number> = {};
                          for (const gm of groupMembers) {
                            if (gm.roomLabel) {
                              counts[gm.roomLabel] = (counts[gm.roomLabel] || 0) + 1;
                            }
                          }
                          const entries = Object.entries(counts);
                          if (entries.length === 0) return null;
                          return (
                            <span className="text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full font-semibold">
                              {entries.map(([rm, cnt]) => `${rm}: ${cnt} guest${cnt > 1 ? 's' : ''}`).join(' · ')}
                            </span>
                          );
                        })()}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setGroupMembers((prev) => [
                            ...prev,
                            {
                              key: `gm-${Date.now()}-${prev.length + 1}`,
                              name: '',
                              phone: '',
                              idType: 'Aadhaar Card',
                              idNumber: '',
                              roomLabel: '',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Plus size={12} /> Add Member
                      </button>
                    </div>

                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {groupMembers.map((gm, idx) => (
                        <div
                          key={gm.key}
                          className="p-2.5 rounded-xl bg-[#0f172a] border border-slate-700/80 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <div className="sm:col-span-3">
                            <input
                              type="text"
                              value={gm.name}
                              onChange={(e) =>
                                setGroupMembers((prev) =>
                                  prev.map((x) => (x.key === gm.key ? { ...x, name: e.target.value } : x))
                                )
                              }
                              placeholder={`Guest ${idx + 1} Name *`}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <select
                              value={gm.idType}
                              onChange={(e) =>
                                setGroupMembers((prev) =>
                                  prev.map((x) => (x.key === gm.key ? { ...x, idType: e.target.value } : x))
                                )
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                            >
                              {ID_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              type="text"
                              value={gm.idNumber}
                              onChange={(e) =>
                                setGroupMembers((prev) =>
                                  prev.map((x) => (x.key === gm.key ? { ...x, idNumber: e.target.value } : x))
                                )
                              }
                              placeholder="ID Proof Number"
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              value={gm.phone}
                              onChange={(e) =>
                                setGroupMembers((prev) =>
                                  prev.map((x) => (x.key === gm.key ? { ...x, phone: e.target.value } : x))
                                )
                              }
                              placeholder="Phone (opt)"
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                          <div className="sm:col-span-2 flex items-center gap-1">
                            <select
                              value={gm.roomLabel}
                              onChange={(e) =>
                                setGroupMembers((prev) =>
                                  prev.map((x) => (x.key === gm.key ? { ...x, roomLabel: e.target.value } : x))
                                )
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                            >
                              <option value="">Select Room</option>
                              {roomsList.map((r) => {
                                const label = `Room ${r.roomNumber}`;
                                const isSelectedInBooking = selectedRooms.some((sr) => sr.roomId === r.id);
                                return (
                                  <option key={r.id} value={label}>
                                    {label} {r.roomTypeName ? `(${r.roomTypeName})` : ''}{isSelectedInBooking ? ' ★' : ''}
                                  </option>
                                );
                              })}
                            </select>
                            {groupMembers.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setGroupMembers((prev) => prev.filter((x) => x.key !== gm.key))}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/30 text-slate-400 hover:text-rose-300 shrink-0 cursor-pointer"
                                title="Remove member"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Address & Nationality */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Residential Address / City
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={guestAddress}
                    onChange={(e) => setGuestAddress(e.target.value)}
                    placeholder="e.g. Flat 402, Cyber Tower, Sector 28, Gurugram, Haryana"
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nationality
                </label>
                <input
                  type="text"
                  value={guestNationality}
                  onChange={(e) => setGuestNationality(e.target.value)}
                  placeholder="Indian"
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
                />
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 2: CORPORATE & GST BILLING DETAILS
             ══════════════════════════════════════════════════════════════════ */}
          <div
            id="section-gst"
            className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Corporate Billing & GST Details
                </h3>
              </div>

              {/* Toggle switch for GST */}
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <span className="text-xs font-medium text-slate-300">
                  Business / GST Invoice?
                </span>
                <input
                  type="checkbox"
                  checked={isCorporateBooking}
                  onChange={(e) => setIsCorporateBooking(e.target.checked)}
                  className="sr-only"
                />
                <div
                  className={`w-10 h-5.5 rounded-full transition-colors relative ${
                    isCorporateBooking ? 'bg-[#00b894]' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform absolute top-0.5 left-0.5 ${
                      isCorporateBooking ? 'translate-x-4.5' : 'translate-x-0'
                    }`}
                  ></div>
                </div>
              </label>
            </div>

            {isCorporateBooking ? (
              <div className="p-4 rounded-xl bg-sky-950/20 border border-sky-500/20 space-y-3 animate-in fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sky-300 mb-1">
                      Company / Organization Name <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Tata Consultancy Services Ltd"
                      className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500 placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-sky-300 mb-1">
                      GSTIN (15-Character GST Number) <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. 07AAAAA0000A1Z5"
                      className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500 placeholder:text-slate-500 font-mono uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-sky-300 mb-1">
                    Company Registered Billing Address
                  </label>
                  <input
                    type="text"
                    value={billingAddress}
                    onChange={(e) => setBillingAddress(e.target.value)}
                    placeholder="e.g. Cyber City Tower B, 4th Floor, DLF Phase 2, Gurugram - 122002"
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500 placeholder:text-slate-500"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                Enable the toggle above if the guest requires a B2B Tax Invoice with company GSTIN for GST tax input credits.
              </p>
            )}
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 3: STAY PERIOD, DURATION & ROOM ALLOCATION
             ══════════════════════════════════════════════════════════════════ */}
          <div
            id="section-stay"
            className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Stay Period & Duration Allocation
                </h3>
              </div>

              {/* Dynamic Stay Nights Badge */}
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#00b894]/15 text-[#00b894] border border-[#00b894]/30 shadow-xs flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5" />
                  <span>
                    {nights} Night{nights > 1 ? 's' : ''} Stay ({daysCount} Days)
                  </span>
                </span>
              </div>
            </div>

            {/* Quick Duration Preset Pills */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-400 font-medium mr-1">Quick Select Duration:</span>
              {[
                { label: '1 Night', n: 1 },
                { label: '2 Nights', n: 2 },
                { label: '3 Nights', n: 3 },
                { label: '5 Nights', n: 5 },
                { label: '7 Nights (1 Wk)', n: 7 },
                { label: '14 Nights (2 Wks)', n: 14 },
              ].map((pill) => (
                <button
                  key={pill.n}
                  type="button"
                  onClick={() => setQuickStayDuration(pill.n)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    nights === pill.n
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-xs'
                      : 'bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700/60'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Dates & Occupancy Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Check-In Date</span>
                  <span className="text-[10px] text-emerald-400 font-normal">12:00 PM</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    required
                    value={arrivalDate}
                    onChange={(e) => setArrivalDate(e.target.value)}
                    onClick={(e) => {
                      try {
                        (e.currentTarget as any).showPicker?.();
                      } catch {}
                    }}
                    onFocus={(e) => {
                      try {
                        (e.currentTarget as any).showPicker?.();
                      } catch {}
                    }}
                    style={{ colorScheme: 'dark' }}
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 pr-9 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] cursor-pointer"
                  />
                  <Calendar className="w-4 h-4 text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Check-Out Date</span>
                  <span className="text-[10px] text-amber-400 font-normal">11:00 AM</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    required
                    min={arrivalDate}
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    onClick={(e) => {
                      try {
                        (e.currentTarget as any).showPicker?.();
                      } catch {}
                    }}
                    onFocus={(e) => {
                      try {
                        (e.currentTarget as any).showPicker?.();
                      } catch {}
                    }}
                    style={{ colorScheme: 'dark' }}
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 pr-9 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] cursor-pointer"
                  />
                  <Calendar className="w-4 h-4 text-amber-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Adults (12+ Yrs)</span>
                  <span className="text-[10px] text-emerald-400 font-normal">
                    Base: {baseOccupancy} incl.
                  </span>
                </label>
                <select
                  value={adults}
                  onChange={(e) => setAdults(Number(e.target.value))}
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                >
                  {[1, 2, 3, 4, 5, 6].map((num) => (
                    <option key={num} value={num} className="bg-slate-900 text-white">
                      {num} Adult{num > 1 ? 's' : ''} {num > baseOccupancy ? `(+${num - baseOccupancy} Extra Friend${num - baseOccupancy > 1 ? 's' : ''})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                  <span>Children (0-11 Yrs)</span>
                  {configuredExtraChildRate > 0 && (
                    <span className="text-[10px] text-slate-400 font-normal">
                      ₹{configuredExtraChildRate}/nt
                    </span>
                  )}
                </label>
                <select
                  value={children}
                  onChange={(e) => setChildren(Number(e.target.value))}
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                >
                  {[0, 1, 2, 3, 4].map((num) => (
                    <option key={num} value={num} className="bg-slate-900 text-white">
                      {num === 0 ? 'No Children' : `${num} Child${num > 1 ? 'ren' : ''}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* ── Extra Person & Room Sharing Surcharge Notice / Card ── */}
            {(extraAdultsCount > 0 || includeExtraBed || (children > 0 && configuredExtraChildRate > 0)) ? (
              <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-950/30 via-slate-900/80 to-teal-950/30 border border-emerald-500/30 space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-emerald-500/20">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                      <Users className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                        Extra Person / Room Sharing Surcharge
                        {extraAdultsCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {extraAdultsCount} Extra Friend{extraAdultsCount > 1 ? 's' : ''} / Guest{extraAdultsCount > 1 ? 's' : ''}
                          </span>
                        )}
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        Base room tariff covers {baseOccupancy} adult{baseOccupancy > 1 ? 's' : ''}. Additional guests sharing this room are charged per night.
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-bold text-emerald-400 font-mono">
                    +₹{totalExtraSharingCharges.toLocaleString('en-IN')} Total
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {/* Extra Adult Rate / Night */}
                  {extraAdultsCount > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center justify-between">
                        <span>Extra Adult Rate / Night (₹)</span>
                        <span className="text-[10px] text-emerald-400">Editable</span>
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          value={effectiveExtraAdultRate}
                          onChange={(e) => setCustomExtraAdultRate(Math.max(0, Number(e.target.value)))}
                          className="w-full bg-[#1e293b]/90 border border-emerald-500/40 rounded-xl px-3 py-1.5 text-xs text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 pr-12"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none">/guest</span>
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-1">
                        Subtotal: {extraAdultsCount} × ₹{effectiveExtraAdultRate} × {nights} nt = <strong className="text-emerald-400">₹{extraAdultChargeTotal.toLocaleString('en-IN')}</strong>
                      </span>
                    </div>
                  )}

                  {/* Extra Rollaway Bed / Mattress Checkbox */}
                  <div className={`p-2.5 rounded-xl border transition-all ${includeExtraBed ? 'bg-teal-950/20 border-teal-500/40' : 'bg-slate-800/40 border-slate-700/60'}`}>
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeExtraBed}
                        onChange={(e) => setIncludeExtraBed(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-800 text-[#00b894] focus:ring-0 w-4 h-4 mt-0.5 cursor-pointer"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-white text-xs block">Extra Bed / Mattress</span>
                        <span className="text-[10px] text-slate-400 block leading-tight mt-0.5">
                          Rollaway bed &amp; extra linen set
                        </span>
                      </div>
                    </label>
                    {includeExtraBed && (
                      <div className="mt-2 pt-2 border-t border-teal-500/20 flex items-center justify-between gap-1">
                        <span className="text-[10px] text-slate-400">Rate / Night:</span>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-slate-400">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={extraBedRatePerNight}
                            onChange={(e) => setExtraBedRatePerNight(Math.max(0, Number(e.target.value)))}
                            className="w-20 bg-[#1e293b] border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-bold text-right focus:outline-none focus:ring-1 focus:ring-teal-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Extra Child Surcharge (Optional) */}
                  {children > 0 && (
                    <div className={`p-2.5 rounded-xl border transition-all ${chargeExtraChild ? 'bg-amber-950/20 border-amber-500/40' : 'bg-slate-800/40 border-slate-700/60'}`}>
                      <label className="flex items-start gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={chargeExtraChild}
                          onChange={(e) => setChargeExtraChild(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-800 text-amber-500 focus:ring-0 w-4 h-4 mt-0.5 cursor-pointer"
                        />
                        <div className="flex-1">
                          <span className="font-bold text-white text-xs block">Charge Extra Child ({children})</span>
                          <span className="text-[10px] text-slate-400 block leading-tight mt-0.5">
                            Additional child sharing fee
                          </span>
                        </div>
                      </label>
                      {chargeExtraChild && (
                        <div className="mt-2 pt-2 border-t border-amber-500/20 flex items-center justify-between gap-1">
                          <span className="text-[10px] text-slate-400">₹/child/nt:</span>
                          <input
                            type="number"
                            min="0"
                            value={effectiveExtraChildRate}
                            onChange={(e) => setCustomExtraChildRate(Math.max(0, Number(e.target.value)))}
                            className="w-20 bg-[#1e293b] border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-bold text-right focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIncludeExtraBed(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800/60 hover:bg-slate-800 text-slate-300 hover:text-emerald-300 border border-slate-700 hover:border-emerald-500/30 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>+ Add Extra Bed / Rollaway Mattress</span>
                </button>
              </div>
            )}

            {/* Multi-Room Selection — Add 1, 2, 3+ Rooms Together */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <BedDouble className="w-4 h-4 text-[#00b894]" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Assigned Rooms ({selectedRooms.length} {selectedRooms.length === 1 ? 'Room' : 'Rooms'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addRoomRow}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#00b894]/15 hover:bg-[#00b894]/25 text-[#00b894] border border-[#00b894]/40 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Another Room</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {selectedRooms.map((row, idx) => {
                  const rowRooms = row.roomTypeId
                    ? roomsList.filter((r) => r.roomTypeId === row.roomTypeId)
                    : roomsList;
                  const usedInOtherRows = new Set(
                    selectedRooms.filter((r) => r.key !== row.key).map((r) => r.roomId).filter(Boolean)
                  );
                  const matchedRoom = roomsList.find((r) => r.id === row.roomId);
                  return (
                    <div
                      key={row.key}
                      className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/70 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                          Room #{idx + 1}
                          {matchedRoom ? ` — Room ${matchedRoom.roomNumber}` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono text-slate-300">
                            ₹{((row.ratePerNight || 0) * nights).toLocaleString('en-IN')} ({nights}N)
                          </span>
                          {selectedRooms.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeRoomRow(row.key)}
                              className="p-1 rounded-lg text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                              title="Remove room"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {/* Step 1: Room Category */}
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Room Category
                          </label>
                          <select
                            value={row.roomTypeId}
                            onChange={(e) => updateRoomRowCategory(row.key, e.target.value)}
                            className="w-full bg-[#1e293b]/80 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                          >
                            <option value="" className="bg-slate-900">— Select Category —</option>
                            {roomTypeOptions.map((rt) => (
                              <option key={rt.id} value={rt.id} className="bg-slate-900 text-white">
                                {rt.name} — ₹{rt.baseRate?.toLocaleString('en-IN')}/night
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Step 2: Physical Room Number */}
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Assign Physical Room
                          </label>
                          <select
                            value={row.roomId}
                            onChange={(e) => updateRoomRowRoom(row.key, e.target.value)}
                            className="w-full bg-[#1e293b]/80 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                          >
                            <option value="" className="bg-slate-900">Auto-Assign Later</option>
                            {rowRooms.map((r) => {
                              const alreadyPicked = usedInOtherRows.has(r.id);
                              const hk = r.housekeepingStatus;
                              const isDirty = r.status === 'AVAILABLE' && hk === 'DIRTY';
                              const isCleaning = r.status === 'AVAILABLE' && hk === 'IN_PROGRESS';
                              const isInspection = r.status === 'AVAILABLE' && hk === 'INSPECTION_PENDING';
                              const statusColor =
                                r.status === 'OCCUPIED'
                                  ? '🔴'
                                  : isDirty
                                  ? '🧹'
                                  : isCleaning || isInspection || r.status !== 'AVAILABLE'
                                  ? '🟡'
                                  : '🟢';
                              const statusLabel = alreadyPicked
                                ? 'ALREADY ADDED'
                                : r.status === 'OCCUPIED'
                                ? 'OCCUPIED'
                                : isDirty
                                ? 'NEEDS CLEANING'
                                : isCleaning
                                ? 'CLEANING'
                                : isInspection
                                ? 'INSPECTION'
                                : (r.status || 'AVAILABLE');
                              return (
                                <option
                                  key={r.id}
                                  value={r.id}
                                  className="bg-slate-900 text-white"
                                  disabled={r.status === 'OCCUPIED' || alreadyPicked}
                                >
                                  {statusColor} Room {r.roomNumber}{r.floor ? ` · Floor ${r.floor}` : ''} [{statusLabel}]
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {/* Rate per Night */}
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Rate / Night (₹)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={row.ratePerNight}
                            onChange={(e) => updateRoomRowRate(row.key, Number(e.target.value))}
                            className="w-full bg-[#1e293b]/80 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Link / Replace / Upgrade Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Room Actions:</span>
                <button
                  type="button"
                  onClick={() => setRoomAllocMode(roomAllocMode === 'link' ? 'select' : 'link')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                    roomAllocMode === 'link'
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-sky-300 hover:border-sky-500/40'
                  }`}
                >
                  <Link2 className="w-3 h-3" /> Link Additional Room
                </button>
                <button
                  type="button"
                  onClick={() => setRoomAllocMode(roomAllocMode === 'replace' ? 'select' : 'replace')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                    roomAllocMode === 'replace'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-amber-300 hover:border-amber-500/40'
                  }`}
                >
                  <ArrowRightLeft className="w-3 h-3" /> Replace Room
                </button>
                <button
                  type="button"
                  onClick={() => setRoomAllocMode(roomAllocMode === 'upgrade' ? 'select' : 'upgrade')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                    roomAllocMode === 'upgrade'
                      ? 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-violet-300 hover:border-violet-500/40'
                  }`}
                >
                  <TrendingUp className="w-3 h-3" /> Upgrade Room
                </button>
              </div>

              {/* Link Additional Room Panel */}
              {roomAllocMode === 'link' && (
                <div className="p-3 rounded-xl bg-sky-950/20 border border-sky-500/20 space-y-2 animate-in fade-in">
                  <p className="text-xs font-bold text-sky-400 flex items-center gap-1.5"><Link2 className="w-3.5 h-3.5" /> Link a Second Room to This Reservation</p>
                  <select
                    value={linkedRoomId}
                    onChange={(e) => setLinkedRoomId(e.target.value)}
                    className="w-full bg-[#1e293b]/70 border border-sky-500/30 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="">— Select Additional Room —</option>
                    {availableOtherRooms.map(r => (
                      <option key={r.id} value={r.id} className="bg-slate-900">
                        Room {r.roomNumber} · {r.roomTypeName} · ₹{r.baseRate}/night
                      </option>
                    ))}
                  </select>
                  {linkedRoomId && (
                    <p className="text-[10px] text-sky-300 font-medium">
                      ✓ Room {roomsList.find(r => r.id === linkedRoomId)?.roomNumber} will be linked to this reservation.
                    </p>
                  )}
                </div>
              )}

              {/* Replace Room Panel */}
              {roomAllocMode === 'replace' && (
                <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-2 animate-in fade-in">
                  <p className="text-xs font-bold text-amber-400 flex items-center gap-1.5"><ArrowRightLeft className="w-3.5 h-3.5" /> Replace Current Room with Another Available Room</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {availableOtherRooms.map(r => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleApplyReplace(r.id)}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-800/60 border border-slate-700 hover:border-amber-500/40 hover:bg-amber-500/5 text-left transition-all"
                      >
                        <div>
                          <div className="text-xs font-bold text-white">Room {r.roomNumber}</div>
                          <div className="text-[10px] text-slate-400">{r.roomTypeName}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-bold text-amber-400">₹{r.baseRate?.toLocaleString('en-IN')}/nt</div>
                          <div className="text-[9px] text-slate-500">{r.status || 'AVAILABLE'}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Upgrade Room Panel */}
              {roomAllocMode === 'upgrade' && (
                <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-500/20 space-y-2 animate-in fade-in">
                  <p className="text-xs font-bold text-violet-400 flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5" /> Upgrade to a Premium Room</p>
                  {upgradeRooms.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">No higher-tier rooms available at this time.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {upgradeRooms.map(r => {
                        const currentRate = roomsList.find(rm => rm.id === selectedRoomId)?.baseRate || 0;
                        const diff = r.baseRate - currentRate;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => handleApplyUpgrade(r.id)}
                            className="flex items-center justify-between p-2 rounded-lg bg-slate-800/60 border border-slate-700 hover:border-violet-500/40 hover:bg-violet-500/5 text-left transition-all"
                          >
                            <div>
                              <div className="text-xs font-bold text-white">Room {r.roomNumber}</div>
                              <div className="text-[10px] text-slate-400">{r.roomTypeName}</div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs font-bold text-violet-400">₹{r.baseRate?.toLocaleString('en-IN')}/nt</div>
                              <div className="text-[9px] text-emerald-400">+₹{diff.toLocaleString('en-IN')} upgrade</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Stay Timeline Summary Banner */}
            <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/60 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <Clock className="w-4 h-4 text-[#00b894]" />
                <span>
                  <strong>Check-in:</strong> {arrivalFormatted} ➔ <strong>Check-out:</strong> {departureFormatted}
                </span>
              </div>
              <div className="text-slate-400">
                Room Subtotal: <strong className="text-white">₹{roomTariffSubtotal.toLocaleString('en-IN')}</strong> ({nights} Night{nights > 1 ? 's' : ''} × ₹{ratePerNight})
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 4: MEAL PLAN SELECTION
             ══════════════════════════════════════════════════════════════════ */}
          <div
            id="section-meals"
            className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Utensils className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Meal Plan Selection (EP, CP, MAP, AP)
                </h3>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-300">
                <span>Add meal cost to total bill</span>
                <input
                  type="checkbox"
                  checked={addMealToTotal}
                  onChange={(e) => setAddMealToTotal(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-800 text-[#00b894] focus:ring-0"
                />
              </label>
            </div>

            {/* 4 Meal Plan Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {dynamicMealPlans.map((plan) => {
                const isSelected = mealPlan === plan.id;
                const cost = plan.costPerPersonPerNight * adults * nights;

                return (
                  <div
                    key={plan.id}
                    onClick={() => setMealPlan(plan.id)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-emerald-500/10 border-emerald-500 shadow-md shadow-emerald-500/10 ring-1 ring-emerald-500'
                        : 'bg-[#1e293b]/50 border-slate-800 hover:border-slate-700 hover:bg-[#1e293b]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`font-black text-sm shrink-0 ${
                            isSelected ? 'text-emerald-400' : 'text-white'
                          }`}
                        >
                          {plan.code}
                        </span>
                        {isSelected ? (
                          <span className="w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center text-white shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        ) : (
                          <span className="text-[9px] text-slate-400 uppercase tracking-wide text-right truncate">{plan.badge}</span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-slate-200 mb-1">{plan.name}</h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{plan.desc}</p>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-800/80 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <span className="text-slate-400 text-[11px]">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={plan.costPerPersonPerNight}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setCustomMealRates((prev) => ({ ...prev, [plan.id]: val }));
                            }}
                            className="w-20 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
                            title="Edit rate per guest per night"
                          />
                          <span className="text-slate-400 text-[10px] whitespace-nowrap">/ guest / nt</span>
                        </div>
                      </div>
                      {plan.costPerPersonPerNight > 0 && addMealToTotal && (
                        <div className="flex items-center justify-between text-[11px] pt-0.5">
                          <span className="text-slate-500">Stay meal total:</span>
                          <span className="font-black text-emerald-400 whitespace-nowrap">+₹{cost.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 5: SPA, POOL & COMPLIMENTARY AMENITIES
             ══════════════════════════════════════════════════════════════════ */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Spa Packages, Pool & Complimentary Amenities
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">Add-on wellness & hotel perks</span>
            </div>

            {/* Spa & Pool Selection Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  <span>Spa & Wellness Experience</span>
                </label>
                <select
                  value={spaPackageId}
                  onChange={(e) => setSpaPackageId(e.target.value)}
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                >
                  {SPA_PACKAGES.map((s) => (
                    <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                      {s.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1 italic">{selectedSpaObj?.desc}</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                  <Waves className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Swimming Pool & Jacuzzi Access</span>
                </label>
                <select
                  value={poolPackageId}
                  onChange={(e) => setPoolPackageId(e.target.value)}
                  className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                >
                  {POOL_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                      {p.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1 italic">{selectedPoolObj?.desc}</p>
              </div>
            </div>

            {/* Standard Complimentary Perks Checkboxes */}
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <span className="block text-xs font-semibold text-slate-300">
                Included Complimentary Perks (Check/Uncheck as applicable):
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {[
                  { key: 'wifi', icon: Wifi, label: 'Free High-Speed Wi-Fi' },
                  { key: 'welcomeDrink', icon: Coffee, label: 'Welcome Drink on Arrival' },
                  { key: 'waterBottles', icon: Droplets, label: '2 Mineral Water Bottles Daily' },
                  { key: 'teaCoffee', icon: Coffee, label: 'Tea & Coffee Maker Station' },
                  { key: 'parking', icon: Car, label: 'Free Guest Parking' },
                  { key: 'dailyHousekeeping', icon: Sparkles, label: 'Daily Housekeeping & Linen' },
                ].map((perk) => {
                  const Icon = perk.icon;
                  const isChecked = !!complimentaryPerks[perk.key];
                  return (
                    <div
                      key={perk.key}
                      onClick={() => togglePerk(perk.key)}
                      className={`flex items-center gap-2 p-2 rounded-xl border transition-all cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-slate-800/40 border-slate-800 text-slate-400 hover:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        readOnly
                        className="rounded border-slate-700 bg-slate-800 text-emerald-500 pointer-events-none"
                      />
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[11px] font-medium truncate">{perk.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Custom Complimentary Perks Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Custom Complimentary Perks / Front Desk Remarks
              </label>
              <input
                type="text"
                value={customComplimentaryNotes}
                onChange={(e) => setCustomComplimentaryNotes(e.target.value)}
                placeholder="e.g. Free late checkout till 2:00 PM approved by Manager, Free Airport Drop"
                className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 6: SPECIAL GUEST OFFER & PROMO (IN-ROOM TABLET)
             ══════════════════════════════════════════════════════════════════ */}
          <div
            id="section-offers"
            className="p-5 rounded-2xl bg-gradient-to-br from-amber-950/20 via-slate-900/80 to-slate-900/60 border border-amber-500/30 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xl">🎁</span>
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    In-Room Tablet Special Offer &amp; Guest Deal
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      Live on Tablet
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Attach an exclusive offer, discount voucher or perk for this guest to see on their in-room tablet screen.
                  </p>
                </div>
              </div>

              {/* Enable / Disable Switch */}
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <span className="text-xs font-semibold text-amber-300">
                  {hasSpecialOffer ? 'Offer Active ✅' : 'No Offer'}
                </span>
                <input
                  type="checkbox"
                  checked={hasSpecialOffer}
                  onChange={(e) => setHasSpecialOffer(e.target.checked)}
                  className="rounded border-amber-500/40 bg-slate-800 text-amber-500 focus:ring-0 w-4 h-4 cursor-pointer"
                />
              </label>
            </div>

            {hasSpecialOffer && (
              <div className="space-y-4 animate-in fade-in">
                {/* Popular Offer Presets Grid */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-2">
                    Select Popular Hotel Deal Preset (or customize below):
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {POPULAR_HOTEL_OFFERS.map((offer) => {
                      const isSelected = selectedOfferPreset === offer.id;
                      return (
                        <button
                          key={offer.id}
                          type="button"
                          onClick={() => {
                            setSelectedOfferPreset(offer.id);
                            if (offer.id !== 'CUSTOM') {
                              setSpecialOfferText(offer.title);
                              setSpecialOfferCode(offer.code);
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? 'bg-amber-500/15 border-amber-500 text-white shadow-sm ring-1 ring-amber-500'
                              : 'bg-slate-800/40 border-slate-700/60 hover:bg-slate-800 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[10px] font-black uppercase text-amber-400">
                              {offer.badge}
                            </span>
                            {offer.code && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-900 text-amber-300 border border-amber-500/20">
                                {offer.code}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold leading-snug">{offer.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Offer Details Form */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Offer Description (Displayed on Room Tablet)
                    </label>
                    <input
                      type="text"
                      value={specialOfferText}
                      onChange={(e) => setSpecialOfferText(e.target.value)}
                      placeholder="e.g. Flat 20% OFF on Spa Treatments & Massages"
                      className="w-full bg-[#1e293b]/80 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Promo / Voucher Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={specialOfferCode}
                      onChange={(e) => setSpecialOfferCode(e.target.value.toUpperCase())}
                      placeholder="e.g. SPA20"
                      className="w-full bg-[#1e293b]/80 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-amber-400 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-slate-500"
                    />
                  </div>
                </div>

                {/* Live Tablet Preview */}
                <div className="p-3 rounded-xl bg-slate-950/70 border border-amber-500/25 flex items-center justify-between flex-wrap gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-base">✨</span>
                    <div>
                      <span className="text-[10px] text-amber-400 font-bold uppercase tracking-wider block">
                        Live Preview on Room {roomsList.find(r => r.id === selectedRoomId)?.roomNumber || 'Display'}:
                      </span>
                      <strong className="text-white">
                        {specialOfferText || 'No offer description entered'}
                      </strong>
                    </div>
                  </div>
                  {specialOfferCode && (
                    <span className="px-2 py-1 rounded-lg bg-amber-500/20 text-amber-300 font-mono font-bold border border-amber-500/30">
                      CODE: {specialOfferCode}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              SECTION 6: BILLING BREAKDOWN, ADVANCE & PAYMENT MODE
             ══════════════════════════════════════════════════════════════════ */}
          <div
            id="section-billing"
            className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#00b894]" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Tariff Breakdown, Advance & Payment Mode
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">Real-time financial summary</span>
            </div>

            {/* Financial Breakdown Table / Card */}
            <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/80 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>Room Base Charges ({nights} Night{nights > 1 ? 's' : ''} × ₹{ratePerNight}):</span>
                <span className="font-semibold text-white">₹{roomTariffSubtotal.toLocaleString('en-IN')}</span>
              </div>

              {extraAdultChargeTotal > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    Extra Person Surcharge ({extraAdultsCount} Extra Guest{extraAdultsCount > 1 ? 's' : ''} × ₹{effectiveExtraAdultRate}/nt × {nights} nt{nights > 1 ? 's' : ''}):
                  </span>
                  <span className="font-semibold text-emerald-400">+₹{extraAdultChargeTotal.toLocaleString('en-IN')}</span>
                </div>
              )}

              {extraBedChargeTotal > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <BedDouble className="w-3.5 h-3.5 text-teal-400" />
                    Extra Bed / Rollaway Mattress ({nights} Night{nights > 1 ? 's' : ''} × ₹{extraBedRatePerNight}):
                  </span>
                  <span className="font-semibold text-teal-400">+₹{extraBedChargeTotal.toLocaleString('en-IN')}</span>
                </div>
              )}

              {extraChildChargeTotal > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Extra Child Surcharge ({extraChildrenCount} Child{extraChildrenCount > 1 ? 'ren' : ''} × ₹{effectiveExtraChildRate}/nt × {nights} nt{nights > 1 ? 's' : ''}):</span>
                  <span className="font-semibold text-amber-400">+₹{extraChildChargeTotal.toLocaleString('en-IN')}</span>
                </div>
              )}

              {mealPlanTotalCost > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Meal Plan ({selectedMealPlanObj.code} - {adults} Adult{adults > 1 ? 's' : ''}):</span>
                  <span className="font-semibold text-emerald-400">+₹{mealPlanTotalCost.toLocaleString('en-IN')}</span>
                </div>
              )}

              {(selectedSpaObj?.price || 0) > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Spa Package ({selectedSpaObj.name.split('(')[0]}):</span>
                  <span className="font-semibold text-violet-400">+₹{selectedSpaObj.price.toLocaleString('en-IN')}</span>
                </div>
              )}

              {(selectedPoolObj?.price || 0) > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Pool Pass ({selectedPoolObj.name.split('(')[0]}):</span>
                  <span className="font-semibold text-cyan-400">+₹{selectedPoolObj.price.toLocaleString('en-IN')}</span>
                </div>
              )}

              <div className="pt-2 border-t border-slate-700 flex items-center justify-between text-sm">
                <span className="font-bold text-white">Grand Total Booking Tariff (before GST):</span>
                <span className="font-extrabold text-white text-base">₹{computedGrandTotal.toLocaleString('en-IN')}</span>
              </div>
              {/* E2E-05: the tariff above is before GST; GST is added on the bill at check-out */}
              {(() => {
                const rate = accommodationGstRate(Number(ratePerNight) || 0, arrivalDate || undefined);
                if (!(rate > 0) || !(computedGrandTotal > 0)) return null;
                const gst = Math.round(computedGrandTotal * rate) / 100;
                return (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>GST on room ≈ {rate}% (worked out on the bill) · estimated total</span>
                    <span className="font-bold text-slate-200">₹{(computedGrandTotal + gst).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                );
              })()}
            </div>

            {/* Advance Deposit & Payment Mode Grid */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                    <span>Advance Deposit Paid (₹)</span>
                    <span className="text-[10px] text-emerald-400">Paid Now</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={computedGrandTotal}
                    value={advanceAmount}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value));
                      setAdvanceAmount(val);
                      if (advancePaymentMode === 'SPLIT') {
                        if (splitCashAmount > 0 && splitCashAmount <= val) {
                          setSplitOnlineAmount(val - splitCashAmount);
                        } else {
                          const half = Math.round(val / 2);
                          setSplitCashAmount(half);
                          setSplitOnlineAmount(val - half);
                        }
                      }
                    }}
                    className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-emerald-400 font-bold focus:outline-none focus:ring-2 focus:ring-[#00b894]"
                  />
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setQuickAdvance(0)}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300"
                    >
                      ₹0 (Due Later)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAdvance(50)}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300"
                    >
                      50% Advance
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAdvance(100)}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300"
                    >
                      100% Full
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                    <span>Payment Mode for Advance</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (advancePaymentMode === 'SPLIT') {
                          setAdvancePaymentMode('CASH');
                        } else {
                          setAdvancePaymentMode('SPLIT');
                          const target = advanceAmount > 0 ? advanceAmount : Math.round(computedGrandTotal * 0.5);
                          if (advanceAmount === 0) setAdvanceAmount(target);
                          const half = Math.round(target / 2);
                          setSplitCashAmount(half);
                          setSplitOnlineAmount(target - half);
                        }
                      }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold transition-all ${
                        advancePaymentMode === 'SPLIT'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                          : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      ⚡ {advancePaymentMode === 'SPLIT' ? 'Split Active' : 'Split Cash+Online'}
                    </button>
                  </label>
                  <select
                    value={advancePaymentMode}
                    onChange={(e) => {
                      const newMode = e.target.value;
                      setAdvancePaymentMode(newMode);
                      if (newMode === 'SPLIT') {
                        const target = advanceAmount > 0 ? advanceAmount : Math.round(computedGrandTotal * 0.5);
                        if (advanceAmount === 0) setAdvanceAmount(target);
                        if (splitCashAmount === 0 && splitOnlineAmount === 0) {
                          const half = Math.round(target / 2);
                          setSplitCashAmount(half);
                          setSplitOnlineAmount(target - half);
                        }
                      }
                    }}
                    className={`w-full bg-[#1e293b]/70 border rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 ${
                      advancePaymentMode === 'SPLIT'
                        ? 'border-amber-500/60 ring-1 ring-amber-500/30 focus:ring-amber-400 text-amber-200'
                        : 'border-slate-700/80 focus:ring-[#00b894]'
                    }`}
                  >
                    <option value="CASH" className="bg-slate-900 text-white">Cash Only</option>
                    <option value="UPI" className="bg-slate-900 text-white">UPI / QR Scan</option>
                    <option value="CARD" className="bg-slate-900 text-white">Credit / Debit Card</option>
                    <option value="NET_BANKING" className="bg-slate-900 text-white">Net Banking / NEFT</option>
                    <option value="SPLIT" className="bg-slate-900 text-amber-300 font-bold">⚡ Split Payment (Cash + Online)</option>
                    <option value="CORPORATE_BILLING" className="bg-slate-900 text-white">Corporate Direct Bill</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Net Balance Due at Checkout
                  </label>
                  <div
                    className={`h-[38px] rounded-xl px-3.5 flex items-center justify-between border font-mono font-bold text-sm ${
                      balanceDue === 0
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    <span>{balanceDue === 0 ? '✓ Fully Paid' : 'Balance Due:'}</span>
                    <span>₹{balanceDue.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              {/* Split Payment Breakdown Box (Cash + Online) */}
              {advancePaymentMode === 'SPLIT' && (
                <div className="p-3.5 bg-gradient-to-r from-amber-500/10 via-slate-800/70 to-emerald-500/10 border border-amber-500/30 rounded-2xl animate-in fade-in duration-200 shadow-lg">
                  <div className="flex items-center justify-between mb-2.5 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                      <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                        ⚡ Split Advance Breakdown: Cash + Online / UPI
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const target = advanceAmount > 0 ? advanceAmount : computedGrandTotal;
                          const half = Math.round(target / 2);
                          setSplitCashAmount(half);
                          setSplitOnlineAmount(target - half);
                          setAdvanceAmount(target);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                      >
                        ⚖️ 50 / 50 Split
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = advanceAmount > 0 ? advanceAmount : computedGrandTotal;
                          setSplitCashAmount(target);
                          setSplitOnlineAmount(0);
                          setAdvanceAmount(target);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                      >
                        💵 All Cash
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = advanceAmount > 0 ? advanceAmount : computedGrandTotal;
                          setSplitCashAmount(0);
                          setSplitOnlineAmount(target);
                          setAdvanceAmount(target);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                      >
                        📱 All Online
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-amber-200 mb-1 flex items-center justify-between">
                        <span>💵 Cash Paid (₹)</span>
                        <span className="text-[10px] text-amber-400 font-mono">Physical Cash</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={splitCashAmount}
                        onChange={(e) => {
                          const cash = Math.max(0, Number(e.target.value));
                          setSplitCashAmount(cash);
                          setAdvanceAmount(cash + splitOnlineAmount);
                        }}
                        className="w-full bg-slate-900/90 border border-amber-500/40 rounded-xl px-3.5 py-2 text-sm text-amber-300 font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
                        placeholder="0"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] font-bold text-emerald-300">
                          📱 Online Paid (₹)
                        </label>
                        <select
                          value={splitOnlineMethod}
                          onChange={(e) => setSplitOnlineMethod(e.target.value as any)}
                          className="bg-slate-900 border border-emerald-500/30 text-[10px] text-emerald-300 rounded px-1.5 py-0.5 focus:outline-none"
                        >
                          <option value="UPI">UPI / QR Scan</option>
                          <option value="CARD">Debit / Credit Card</option>
                          <option value="NET_BANKING">Net Banking</option>
                        </select>
                      </div>
                      <input
                        type="number"
                        min="0"
                        value={splitOnlineAmount}
                        onChange={(e) => {
                          const online = Math.max(0, Number(e.target.value));
                          setSplitOnlineAmount(online);
                          setAdvanceAmount(splitCashAmount + online);
                        }}
                        className="w-full bg-slate-900/90 border border-emerald-500/40 rounded-xl px-3.5 py-2 text-sm text-emerald-300 font-bold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        placeholder="0"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        UPI / Txn Reference (Optional)
                      </label>
                      <input
                        type="text"
                        value={splitOnlineRef}
                        onChange={(e) => setSplitOnlineRef(e.target.value)}
                        placeholder="e.g. UTR / Txn ID / Receipt #"
                        className="w-full bg-slate-900/90 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500 placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  {/* Real-time Math Verification Strip */}
                  <div className="mt-2.5 pt-2 border-t border-white/5 flex items-center justify-between text-xs font-mono flex-wrap gap-2">
                    <div className="flex items-center gap-2 text-slate-300">
                      <span>
                        Cash: <strong className="text-amber-300">₹{splitCashAmount.toLocaleString('en-IN')}</strong>
                      </span>
                      <span>+</span>
                      <span>
                        {splitOnlineMethod === 'UPI' ? 'UPI' : splitOnlineMethod === 'CARD' ? 'Card' : 'Net Banking'}: <strong className="text-emerald-300">₹{splitOnlineAmount.toLocaleString('en-IN')}</strong>
                      </span>
                      <span>=</span>
                      <span>
                        Total Advance: <strong className="text-white font-bold">₹{(splitCashAmount + splitOnlineAmount).toLocaleString('en-IN')}</strong>
                      </span>
                    </div>

                    {splitCashAmount + splitOnlineAmount !== advanceAmount && (
                      <button
                        type="button"
                        onClick={() => setAdvanceAmount(splitCashAmount + splitOnlineAmount)}
                        className="text-[11px] text-amber-400 underline hover:text-amber-300 font-semibold cursor-pointer"
                      >
                        Sync Total Advance (₹{(splitCashAmount + splitOnlineAmount).toLocaleString('en-IN')})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Guest Notes & Requests */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Guest Notes & Front Desk Special Requests
              </label>
              <textarea
                rows={2}
                value={guestNotes}
                onChange={(e) => setGuestNotes(e.target.value)}
                placeholder="e.g. VIP guest, high floor room, extra towels, non-smoking floor, late arrival expected..."
                className="w-full bg-[#1e293b]/70 border border-slate-700/80 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#00b894] placeholder:text-slate-500"
              ></textarea>
            </div>
          </div>

          {/* ── Mobile Bottom Action Bar (hidden on lg where sidebar shows) ── */}
          <div className="lg:hidden pt-3 flex items-center justify-between flex-wrap gap-3 border-t border-slate-800">
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300">
                Rooms: <strong className="text-white">{selectedRooms.length}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300">
                Duration: <strong className="text-white">{nights}N</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300">
                Total: <strong className="text-white">₹{computedGrandTotal.toLocaleString('en-IN')}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300">
                Due: <strong className={balanceDue > 0 ? 'text-rose-400' : 'text-emerald-400'}>₹{balanceDue.toLocaleString('en-IN')}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-xs font-bold bg-[#00b894] hover:bg-[#00a884] active:scale-[0.98] text-white rounded-xl flex items-center gap-2 shadow-lg shadow-[#00b894]/25 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingBooking ? 'Update Real Booking' : 'Save Real Booking'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
          </div>

          {/* ── Right-Hand Live Booking Summary Sidebar (Always Visible on Desktop) ── */}
          <aside className="hidden lg:flex lg:w-80 xl:w-[340px] flex-col border-l border-slate-800 bg-slate-900/60 p-5 justify-between shrink-0 overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
                <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-[#00b894]" />
                  Live Booking Summary
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                  {nights}N / {daysCount}D
                </span>
              </div>

              {/* Source & Agent */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-800 space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Booking Source</div>
                {bookingSource === 'AGENT' ? (
                  <div>
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5" />
                      <span>{selectedAgentObj ? `${selectedAgentObj.name}${selectedAgentObj.companyName ? ` (${selectedAgentObj.companyName})` : ''}` : 'Select an Agent'}</span>
                    </div>
                    {selectedAgentObj && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Comm: {agentCommissionRate}% (₹{agentCommissionAmount.toLocaleString('en-IN')}) · {agentBillingMode === 'BILL_TO_AGENT' ? 'Bill to Agent' : 'Guest Pays'}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs font-bold text-emerald-400">Direct / Walk-in Guest</div>
                )}
              </div>

              {/* Guest & KYC Status */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Guest &amp; KYC</span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${idNumber.trim() ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-300'}`}>
                    {idNumber.trim() ? 'KYC Entered' : 'KYC Pending'}
                  </span>
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {guestFirstName.trim() ? `${guestFirstName} ${guestLastName}`.trim() : 'Enter guest name...'}
                </div>
                {guestMobile.trim() && <div className="text-[11px] text-slate-400">{guestMobile}</div>}
              </div>

              {/* Selected Rooms */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Rooms ({selectedRooms.length})
                  </span>
                  <span className="text-[10px] text-slate-400">{adults}A · {children}C</span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {selectedRooms.map((r, i) => {
                    const rm = roomsList.find((x) => x.id === r.roomId);
                    const rt = roomTypeOptions.find((x) => x.id === r.roomTypeId);
                    return (
                      <div key={r.key} className="flex items-center justify-between text-xs bg-slate-900/60 px-2.5 py-1.5 rounded-lg">
                        <span className="text-slate-200 font-medium truncate">
                          {rm ? `Room ${rm.roomNumber}` : `Room #${i + 1} (Auto)`}
                          {rt ? ` · ${rt.name}` : ''}
                        </span>
                        <span className="text-white font-mono font-bold shrink-0 ml-2">
                          ₹{((r.ratePerNight || 0) * nights).toLocaleString('en-IN')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Price Breakdown */}
              <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Rooms ({selectedRooms.length} × {nights}N)</span>
                  <span className="font-mono">₹{roomTariffSubtotal.toLocaleString('en-IN')}</span>
                </div>
                {totalExtraSharingCharges > 0 && (
                  <div className="flex justify-between text-slate-300">
                    <span>Extra Guests / Bed</span>
                    <span className="font-mono">₹{totalExtraSharingCharges.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {mealPlanTotalCost > 0 && (
                  <div className="flex justify-between text-slate-300">
                    <span>Meal Plan ({mealPlan})</span>
                    <span className="font-mono">₹{mealPlanTotalCost.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {((selectedSpaObj?.price || 0) + (selectedPoolObj?.price || 0)) > 0 && (
                  <div className="flex justify-between text-slate-300">
                    <span>Spa &amp; Pool</span>
                    <span className="font-mono">₹{((selectedSpaObj?.price || 0) + (selectedPoolObj?.price || 0)).toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-700 flex justify-between font-bold text-sm text-white">
                  <span>Grand Total (before GST)</span>
                  <span className="font-mono">₹{computedGrandTotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>Advance Paid</span>
                  <span className="font-mono">₹{(advanceAmount || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between font-bold text-sm">
                  <span className="text-slate-300">Balance Due</span>
                  <span className={`font-mono ${balanceDue > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    ₹{balanceDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-800 space-y-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 text-xs font-bold bg-[#00b894] hover:bg-[#00a884] active:scale-[0.98] text-white rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-[#00b894]/25 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving to Database...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingBooking ? 'Update Real Booking' : 'Save Real Booking'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </aside>
        </form>
      </div>
    </div>,
    document.body
  );
}
