'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Users,
  Crown,
  Calendar,
  BedDouble,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Plus,
  Trash2,
  CheckCircle2,
  Loader2,
  Search,
  Building2,
  Handshake,
  Sparkles,
  Camera,
} from 'lucide-react';
import { toast } from 'sonner';
import type { RoomOption } from './QuickReservationModal';

interface GroupBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  roomsList: RoomOption[];
  initialArrivalDate?: string;
  initialDepartureDate?: string;
  editingBooking?: any | null;
}

interface SelectedGroupRoom {
  roomId: string;
  roomNumber: string;
  roomTypeId: string;
  roomTypeName: string;
  ratePerNight: number;
  adults: number;
  children: number;
}

interface GroupMemberRow {
  name: string;
  phone: string;
  idType: string;
  idNumber: string;
  roomLabel: string;
  photoUrl?: string;
}

interface GroupExtraItem {
  name: string;
  qty: number;
  price: number;
}

function getTodayDateString() {
  return new Date().toISOString().split('T')[0];
}

function getTomorrowDateString() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

export function GroupBookingModal({
  isOpen,
  onClose,
  onCreated,
  roomsList,
  initialArrivalDate,
  initialDepartureDate,
  editingBooking,
}: GroupBookingModalProps) {
  // Group Info
  const [groupName, setGroupName] = useState('');
  const [groupType, setGroupType] = useState<'FAMILY' | 'CORPORATE' | 'TOUR' | 'EVENT' | 'OTHER'>('FAMILY');
  const [bookingSource, setBookingSource] = useState<'DIRECT' | 'AGENT' | 'CORPORATE'>('DIRECT');

  // Agent / Corporate
  const [agents, setAgents] = useState<any[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [agentCommissionRate, setAgentCommissionRate] = useState<number>(10);
  const [agentVoucherNo, setAgentVoucherNo] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [gstNumber, setGstNumber] = useState('');

  // Group Leader Details
  const [leaderFirstName, setLeaderFirstName] = useState('');
  const [leaderLastName, setLeaderLastName] = useState('');
  const [leaderMobile, setLeaderMobile] = useState('');
  const [leaderEmail, setLeaderEmail] = useState('');
  const [leaderAddress, setLeaderAddress] = useState('');
  const [leaderNationality, setLeaderNationality] = useState('Indian');
  const [leaderIdType, setLeaderIdType] = useState('Aadhaar Card');
  const [leaderIdNumber, setLeaderIdNumber] = useState('');
  const [leaderRoom, setLeaderRoom] = useState('');
  const [leaderPhotoUrl, setLeaderPhotoUrl] = useState('');

  // Quick Leader Search
  const [guestSearch, setGuestSearch] = useState('');
  const [guestResults, setGuestResults] = useState<any[]>([]);
  const [selectedExistingGuestId, setSelectedExistingGuestId] = useState<string | null>(null);

  // Stay Dates & Meal Plan
  const [arrivalDate, setArrivalDate] = useState(initialArrivalDate || getTodayDateString());
  const [departureDate, setDepartureDate] = useState(initialDepartureDate || getTomorrowDateString());
  const [mealPlan, setMealPlan] = useState<'EP' | 'CP' | 'MAP' | 'AP'>('EP');

  // Multi-Room Selection
  const [selectedRooms, setSelectedRooms] = useState<SelectedGroupRoom[]>([]);
  const [roomSearch, setRoomSearch] = useState('');

  // Group Members (optional list)
  const [members, setMembers] = useState<GroupMemberRow[]>([]);

  // Extras & Add-ons
  const [extraBedsCount, setExtraBedsCount] = useState<number>(0);
  const [extraBedRate, setExtraBedRate] = useState<number>(800);
  const [extraAdultsCount, setExtraAdultsCount] = useState<number>(0);
  const [extraAdultRate, setExtraAdultRate] = useState<number>(1000);
  const [extraItems, setExtraItems] = useState<GroupExtraItem[]>([]);

  // Pricing & Payment
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [advanceAmount, setAdvanceAmount] = useState<number>(0);
  const [advancePaymentMode, setAdvancePaymentMode] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [specialNotes, setSpecialNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const hydratedIdRef = useRef<string | null>(null);

  // Fetch agents when modal opens
  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/hotel/agents')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.data)) {
          setAgents(d.data);
        }
      })
      .catch(() => {});
  }, [isOpen]);

  // Hydrate when editing an existing group booking
  useEffect(() => {
    if (!isOpen) {
      hydratedIdRef.current = null;
      return;
    }
    if (!editingBooking || hydratedIdRef.current === editingBooking.id) return;
    hydratedIdRef.current = editingBooking.id;
    const b = editingBooking;
    const notesStr = String(b.addOnNotes || '');
    const grpMatch = notesStr.match(/\[GROUP BOOKING:\s*([^|\]]+)/i);
    const typeMatch = notesStr.match(/Type:\s*(FAMILY|CORPORATE|TOUR|EVENT|OTHER)/i);
    const notesMatch = notesStr.match(/Notes:\s*([^|]+)/i);
    const discMatch = notesStr.match(/Group Discount:\s*₹([\d,]+)/i);
    setGroupName(grpMatch?.[1]?.trim() || b.companyName || `${b.guest?.firstName || 'Guest'} Group`);
    if (typeMatch?.[1]) setGroupType(typeMatch[1].toUpperCase() as any);
    if (notesMatch?.[1]) setSpecialNotes(notesMatch[1].trim());
    if (discMatch?.[1]) setDiscountAmount(Number(discMatch[1].replace(/,/g, '')) || 0);

    setLeaderFirstName(b.guest?.firstName || '');
    setLeaderLastName(b.guest?.lastName || '');
    setLeaderMobile(b.guest?.mobile || '');
    setLeaderEmail(b.guest?.email || '');
    setLeaderAddress(b.guest?.address || '');
    if (b.guest?.idType) setLeaderIdType(b.guest.idType);
    if (b.guest?.idNumber) setLeaderIdNumber(b.guest.idNumber);

    if (b.arrivalDate) setArrivalDate(new Date(b.arrivalDate).toISOString().split('T')[0]);
    if (b.departureDate) setDepartureDate(new Date(b.departureDate).toISOString().split('T')[0]);
    const mp = b.mealPlan === 'RO' ? 'EP' : b.mealPlan || 'EP';
    if (['EP', 'CP', 'MAP', 'AP'].includes(mp)) setMealPlan(mp as any);

    setAdvanceAmount(Number(b.advanceAmount || 0));
    setCompanyName(b.companyName || '');
    setGstNumber(b.gstNumber || '');
    if (b.companyName || b.gstNumber) setBookingSource('CORPORATE');
    setExtraBedsCount(Number(b.extraBed ? 1 : 0));
    setExtraAdultsCount(Number(b.extraAdults || 0));

    if (Array.isArray(b.rooms) && b.rooms.length > 0) {
      setSelectedRooms(
        b.rooms.map((rr: any) => {
          const rm = roomsList.find((x) => x.id === rr.roomId);
          return {
            roomId: rr.roomId || rr.room?.id || '',
            roomNumber: rr.room?.roomNumber || rm?.roomNumber || 'TBA',
            roomTypeId: rr.room?.roomTypeId || rm?.roomTypeId || b.roomTypeId || '',
            roomTypeName: rr.room?.roomType?.name || rm?.roomTypeName || b.roomType?.name || 'Room',
            ratePerNight: Number(rr.ratePerNight || rm?.baseRate || 0),
            adults: Math.max(1, Math.round((b.adults || 1) / b.rooms.length)),
            children: 0,
          };
        }),
      );
    }
  }, [isOpen, editingBooking, roomsList]);

  // Search existing guests for Group Leader autofill
  useEffect(() => {
    if (!isOpen || guestSearch.trim().length < 2) {
      setGuestResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/hotel/guests?search=${encodeURIComponent(guestSearch.trim())}`);
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          setGuestResults(data.data.slice(0, 5));
        }
      } catch {
        setGuestResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [guestSearch, isOpen]);

  const nights = useMemo(() => {
    const start = new Date(arrivalDate);
    const end = new Date(departureDate);
    const diff = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 1;
  }, [arrivalDate, departureDate]);

  const availableRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return roomsList.filter((r) => {
      if (!q) return true;
      return (
        r.roomNumber.toLowerCase().includes(q) ||
        r.roomTypeName.toLowerCase().includes(q)
      );
    });
  }, [roomsList, roomSearch]);

  const toggleRoom = (room: RoomOption) => {
    setSelectedRooms((prev) => {
      const exists = prev.some((r) => r.roomId === room.id);
      if (exists) {
        const next = prev.filter((r) => r.roomId !== room.id);
        if (leaderRoom === room.roomNumber) {
          setLeaderRoom(next[0]?.roomNumber || '');
        }
        return next;
      }
      const next = [
        ...prev,
        {
          roomId: room.id,
          roomNumber: room.roomNumber,
          roomTypeId: room.roomTypeId,
          roomTypeName: room.roomTypeName,
          ratePerNight: Number(room.baseRate || 0),
          adults: 2,
          children: 0,
        },
      ];
      if (!leaderRoom) {
        setLeaderRoom(room.roomNumber);
      }
      return next;
    });
  };

  const updateRoomField = (roomId: string, field: keyof SelectedGroupRoom, value: number) => {
    setSelectedRooms((prev) =>
      prev.map((r) => (r.roomId === roomId ? { ...r, [field]: Math.max(0, value) } : r))
    );
  };

  const totalAdults = useMemo(
    () => selectedRooms.reduce((sum, r) => sum + (Number(r.adults) || 0), 0),
    [selectedRooms]
  );
  const totalChildren = useMemo(
    () => selectedRooms.reduce((sum, r) => sum + (Number(r.children) || 0), 0),
    [selectedRooms]
  );

  const roomTariffTotal = useMemo(
    () => selectedRooms.reduce((sum, r) => sum + (Number(r.ratePerNight) || 0) * nights, 0),
    [selectedRooms, nights]
  );

  const extrasTotal = useMemo(() => {
    const bedTotal = (Number(extraBedsCount) || 0) * (Number(extraBedRate) || 0) * nights;
    const adultTotal = (Number(extraAdultsCount) || 0) * (Number(extraAdultRate) || 0) * nights;
    const customTotal = extraItems.reduce(
      (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0),
      0
    );
    return bedTotal + adultTotal + customTotal;
  }, [extraBedsCount, extraBedRate, extraAdultsCount, extraAdultRate, extraItems, nights]);

  const grandTotal = Math.max(0, roomTariffTotal + extrasTotal - (Number(discountAmount) || 0));
  const balanceDue = Math.max(0, grandTotal - (Number(advanceAmount) || 0));

  const addMemberRow = () => {
    // Pick the first selected room that doesn't yet have a leader or member assigned
    const assignedSet = new Set([
      ...(leaderRoom ? [leaderRoom] : []),
      ...members.map((m) => m.roomLabel).filter(Boolean),
    ]);
    const nextUnassigned = selectedRooms.find((r) => !assignedSet.has(r.roomNumber));
    setMembers((prev) => [
      ...prev,
      {
        name: '',
        phone: '',
        idType: 'Aadhaar Card',
        idNumber: '',
        roomLabel: nextUnassigned?.roomNumber || selectedRooms[0]?.roomNumber || '',
      },
    ]);
  };

  const autoCreateMemberSlotsForRooms = () => {
    if (selectedRooms.length === 0) {
      toast.error('Please select rooms first.');
      return;
    }
    const existingRooms = new Set([
      ...(leaderRoom ? [leaderRoom] : []),
      ...members.map((m) => m.roomLabel).filter(Boolean),
    ]);
    const newRows: GroupMemberRow[] = selectedRooms
      .filter((r) => !existingRooms.has(r.roomNumber))
      .map((r) => ({
        name: '',
        phone: '',
        idType: 'Aadhaar Card',
        idNumber: '',
        roomLabel: r.roomNumber,
      }));
    if (newRows.length === 0) {
      toast.info('All selected rooms already have a member or leader assigned.');
      return;
    }
    setMembers((prev) => [...prev, ...newRows]);
  };

  const updateMemberRow = (idx: number, field: keyof GroupMemberRow, val: string) => {
    setMembers((prev) => prev.map((m, i) => (i === idx ? { ...m, [field]: val } : m)));
  };

  const removeMemberRow = (idx: number) => {
    setMembers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleImageFileSelect = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image size exceeds 5MB limit. Please choose a smaller photo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const resetForm = () => {
    setGroupName('');
    setGroupType('FAMILY');
    setBookingSource('DIRECT');
    setSelectedAgentId('');
    setAgentVoucherNo('');
    setCompanyName('');
    setGstNumber('');
    setLeaderFirstName('');
    setLeaderLastName('');
    setLeaderMobile('');
    setLeaderEmail('');
    setLeaderAddress('');
    setLeaderIdNumber('');
    setLeaderRoom('');
    setLeaderPhotoUrl('');
    setGuestSearch('');
    setGuestResults([]);
    setSelectedExistingGuestId(null);
    setSelectedRooms([]);
    setMembers([]);
    setExtraBedsCount(0);
    setExtraAdultsCount(0);
    setExtraItems([]);
    setDiscountAmount(0);
    setAdvanceAmount(0);
    setSpecialNotes('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!groupName.trim()) {
      toast.error('Please enter a Group Name / Event title.');
      return;
    }
    if (!leaderFirstName.trim()) {
      toast.error('Please enter the Group Leader first name.');
      return;
    }
    if (!leaderMobile.trim() || leaderMobile.trim().length < 7) {
      toast.error('Please enter a valid mobile number for the Group Leader.');
      return;
    }
    if (selectedRooms.length === 0) {
      toast.error('Please select at least 1 room for the Group Booking.');
      return;
    }

    setSubmitting(true);
    try {
      const validMembers = members.filter((m) => m.name.trim() || m.idNumber.trim());
      const groupNotesParts = [
        `[GROUP BOOKING: ${groupName.trim()}]`,
        `Type: ${groupType}`,
        `Group Leader: ${leaderFirstName.trim()} ${leaderLastName.trim()} (${leaderMobile.trim()})${leaderRoom ? ` [Rm ${leaderRoom}]` : ''}`,
        `Rooms: ${selectedRooms.map((r) => r.roomNumber).join(', ')} (${selectedRooms.length} rooms)`,
        validMembers.length > 0
          ? `Members (${validMembers.length}): ${validMembers
              .map(
                (m, i) =>
                  `${i + 1}. ${m.name.trim() || 'Guest'} (${m.idType}: ${m.idNumber.trim() || 'Pending'}${
                    m.phone.trim() ? `, Ph: ${m.phone.trim()}` : ''
                  }${m.roomLabel.trim() ? `, Rm: ${m.roomLabel.trim()}` : ''}${m.photoUrl ? ', Photo Attached' : ''})`
              )
              .join('; ')}`
          : '',
        extraBedsCount > 0 ? `Extra Beds: ${extraBedsCount} × ₹${extraBedRate}/nt` : '',
        extraAdultsCount > 0 ? `Extra Adults: ${extraAdultsCount} × ₹${extraAdultRate}/nt` : '',
        extraItems.filter((it) => it.name.trim()).length > 0
          ? `Extras: ${extraItems
              .filter((it) => it.name.trim())
              .map((it) => `${it.name.trim()} x${it.qty} (₹${it.price})`)
              .join(', ')}`
          : '',
        discountAmount > 0 ? `Group Discount: ₹${discountAmount.toLocaleString('en-IN')}` : '',
        advanceAmount > 0
          ? `Advance Paid: ₹${advanceAmount.toLocaleString('en-IN')} via ${advancePaymentMode}`
          : '',
        specialNotes.trim() ? `Notes: ${specialNotes.trim()}` : '',
      ].filter(Boolean);

      const selectedAgentObj = agents.find((a) => a.id === selectedAgentId);
      const commissionAmt =
        bookingSource === 'AGENT' && selectedAgentObj
          ? Math.round((grandTotal * Number(agentCommissionRate || 0)) / 100)
          : 0;

      const payload = {
        guestId: selectedExistingGuestId || undefined,
        guestFirstName: leaderFirstName.trim(),
        firstName: leaderFirstName.trim(),
        guestLastName: leaderLastName.trim(),
        lastName: leaderLastName.trim(),
        guestMobile: leaderMobile.trim(),
        mobile: leaderMobile.trim(),
        guestEmail: leaderEmail.trim(),
        email: leaderEmail.trim(),
        guestAddress: leaderAddress.trim(),
        address: leaderAddress.trim(),
        guestNationality: leaderNationality || 'Indian',
        nationality: leaderNationality || 'Indian',
        idType: leaderIdType,
        idNumber: leaderIdNumber.trim(),
        documentUrl: leaderPhotoUrl || '',
        assignedRoomId: selectedRooms[0].roomId,
        rooms: selectedRooms.map((r) => ({
          roomId: r.roomId,
          roomTypeId: r.roomTypeId,
          ratePerNight: Number(r.ratePerNight) || 0,
          adults: Number(r.adults || 1),
          children: Number(r.children || 0),
        })),
        roomTypeId: selectedRooms[0].roomTypeId,
        ratePerNight: selectedRooms[0].ratePerNight,
        agentData:
          bookingSource === 'AGENT' && selectedAgentId
            ? {
                agentId: selectedAgentId,
                commissionRate: Number(agentCommissionRate || 0),
                commissionAmount: commissionAmt,
                voucherNo: agentVoucherNo.trim() || null,
                billingMode: 'HOTEL_COLLECTS',
              }
            : null,
        arrivalDate,
        departureDate,
        adults: totalAdults || 1,
        children: totalChildren || 0,
        extraAdults: extraAdultsCount,
        extraAdultCharge: extraAdultsCount * extraAdultRate * nights,
        extraBed: extraBedsCount > 0,
        extraBedCharge: extraBedsCount * extraBedRate * nights,
        mealPlan,
        totalAmount: grandTotal,
        advanceAmount: Number(advanceAmount || 0),
        dueAmount: balanceDue,
        addOnNotes: groupNotesParts.join(' | '),
        gstNumber: bookingSource === 'CORPORATE' && gstNumber.trim() ? gstNumber.trim().toUpperCase() : null,
        companyName: bookingSource === 'CORPORATE' && companyName.trim() ? companyName.trim() : null,
      };

      const isEdit = Boolean(editingBooking?.id);
      const res = await fetch('/api/hotel/bookings', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEdit
            ? {
                id: editingBooking.id,
                ...payload,
                guestFirstName: leaderFirstName.trim(),
                guestLastName: leaderLastName.trim(),
                guestMobile: leaderMobile.trim(),
                guestEmail: leaderEmail.trim(),
                guestAddress: leaderAddress.trim(),
                idType: leaderIdType,
                idNumber: leaderIdNumber.trim(),
                assignedRoomId: selectedRooms[0]?.roomId,
              }
            : payload,
        ),
      });
      const data = await res.json();

      if (data.success) {
        toast.success(
          isEdit
            ? `Group Booking "${groupName.trim()}" updated!`
            : `Group Booking "${groupName.trim()}" created (${selectedRooms.length} rooms)!`,
        );
        resetForm();
        onCreated();
        onClose();
      } else {
        toast.error(data.error || data.message || 'Failed to create group booking.');
      }
    } catch {
      toast.error('Network error while creating group booking.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#0b101d] border border-cyan-500/30 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-cyan-950/60 via-slate-900 to-indigo-950/60 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300">
              <Users size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-white">New Group Booking</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  MULTI-ROOM
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Dedicated form with Group Leader details, multi-room allocation &amp; group members
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Group Overview & Source */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-400">
              <Sparkles size={14} />
              <span>1. Group Details &amp; Booking Source</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Group Name / Event Title *
                </label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g. Sharma Wedding Party, Infosys Offsite..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-cyan-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Group Category
                </label>
                <select
                  value={groupType}
                  onChange={(e) => setGroupType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-cyan-500 outline-none"
                >
                  <option value="FAMILY">Family / Wedding</option>
                  <option value="CORPORATE">Corporate / Offsite</option>
                  <option value="TOUR">Tour / Travel Group</option>
                  <option value="EVENT">Event / Conference</option>
                  <option value="OTHER">Other Group</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {([
                { key: 'DIRECT', label: 'Direct / Walk-In', icon: Users },
                { key: 'AGENT', label: 'Travel Agent', icon: Handshake },
                { key: 'CORPORATE', label: 'Corporate / GST', icon: Building2 },
              ] as const).map((src) => {
                const Icon = src.icon;
                const active = bookingSource === src.key;
                return (
                  <button
                    key={src.key}
                    type="button"
                    onClick={() => setBookingSource(src.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{src.label}</span>
                  </button>
                );
              })}
            </div>

            {bookingSource === 'AGENT' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Select Travel Agent</label>
                  <select
                    value={selectedAgentId}
                    onChange={(e) => {
                      setSelectedAgentId(e.target.value);
                      const ag = agents.find((a) => a.id === e.target.value);
                      if (ag?.commissionRate != null) setAgentCommissionRate(Number(ag.commissionRate));
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  >
                    <option value="">— Choose Agent —</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.agentCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Commission (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={agentCommissionRate}
                    onChange={(e) => setAgentCommissionRate(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Agent Voucher No.</label>
                  <input
                    type="text"
                    value={agentVoucherNo}
                    onChange={(e) => setAgentVoucherNo(e.target.value)}
                    placeholder="Optional voucher ref"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
              </div>
            )}

            {bookingSource === 'CORPORATE' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Company Name</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company / Organization Name"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    placeholder="e.g. 27AABCU9603R1ZM"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white uppercase outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. Group Leader Details */}
          <div className="bg-gradient-to-br from-amber-950/20 via-slate-900/70 to-slate-900/70 border border-amber-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                <Crown size={14} />
                <span>2. Group Leader Details (Primary Contact &amp; Folio Holder)</span>
              </div>

              {/* Quick search existing guest */}
              <div className="relative w-full sm:w-64">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={guestSearch}
                  onChange={(e) => setGuestSearch(e.target.value)}
                  placeholder="Search existing guest..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
                {guestResults.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-slate-950 border border-slate-700 rounded-xl shadow-xl overflow-hidden">
                    {guestResults.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setSelectedExistingGuestId(g.id);
                          setLeaderFirstName(g.firstName || '');
                          setLeaderLastName(g.lastName || '');
                          setLeaderMobile(g.mobile || '');
                          setLeaderEmail(g.email || '');
                          setLeaderAddress(g.address || '');
                          setLeaderIdType(g.idType || 'Aadhaar Card');
                          setLeaderIdNumber(g.idNumber || '');
                          setGuestSearch('');
                          setGuestResults([]);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-slate-800 text-slate-200 border-b border-slate-800/60 last:border-0"
                      >
                        <div className="font-bold">{g.firstName} {g.lastName}</div>
                        <div className="text-[10px] text-slate-400">{g.mobile}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Leader First Name *</label>
                <input
                  type="text"
                  required
                  value={leaderFirstName}
                  onChange={(e) => setLeaderFirstName(e.target.value)}
                  placeholder="First Name"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Leader Last Name</label>
                <input
                  type="text"
                  value={leaderLastName}
                  onChange={(e) => setLeaderLastName(e.target.value)}
                  placeholder="Last Name"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1 flex items-center gap-1">
                  <Phone size={11} /> Leader Mobile *
                </label>
                <input
                  type="tel"
                  required
                  value={leaderMobile}
                  onChange={(e) => setLeaderMobile(e.target.value)}
                  placeholder="10-digit Mobile"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-amber-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1 flex items-center gap-1">
                  <Mail size={11} /> Email
                </label>
                <input
                  type="email"
                  value={leaderEmail}
                  onChange={(e) => setLeaderEmail(e.target.value)}
                  placeholder="leader@email.com"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1 flex items-center gap-1">
                  <MapPin size={11} /> City / Address
                </label>
                <input
                  type="text"
                  value={leaderAddress}
                  onChange={(e) => setLeaderAddress(e.target.value)}
                  placeholder="City or Address"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Leader ID Type</label>
                <select
                  value={leaderIdType}
                  onChange={(e) => setLeaderIdType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                >
                  <option value="Aadhaar Card">Aadhaar Card</option>
                  <option value="Passport">Passport</option>
                  <option value="Driving License">Driving License</option>
                  <option value="Voter ID">Voter ID</option>
                  <option value="PAN Card">PAN Card</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Leader ID Number</label>
                <input
                  type="text"
                  value={leaderIdNumber}
                  onChange={(e) => setLeaderIdNumber(e.target.value)}
                  placeholder="ID Number"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-amber-300 block mb-1 flex items-center gap-1">
                  <BedDouble size={11} /> Leader Room
                </label>
                <select
                  value={leaderRoom}
                  onChange={(e) => setLeaderRoom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-xs text-white outline-none"
                >
                  <option value="">— Select Room —</option>
                  {selectedRooms.map((r) => (
                    <option key={r.roomId} value={r.roomNumber}>
                      Rm {r.roomNumber} ({r.roomTypeName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Leader Photo / ID Upload */}
            <div className="flex items-center gap-3 pt-1">
              <label className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <Camera size={13} />
                <span>{leaderPhotoUrl ? 'Change Leader Photo / ID' : 'Upload Leader Photo / ID'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageFileSelect(e, (url) => setLeaderPhotoUrl(url))}
                />
              </label>
              {leaderPhotoUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={leaderPhotoUrl}
                    alt="Leader"
                    className="w-9 h-9 rounded-lg object-cover border border-amber-500/40"
                  />
                  <button
                    type="button"
                    onClick={() => setLeaderPhotoUrl('')}
                    className="text-[11px] text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 3. Dates & Multi-Room Allocation */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-400">
                <BedDouble size={14} />
                <span>3. Stay Dates &amp; Select Group Rooms ({selectedRooms.length} Selected)</span>
              </div>
              <span className="text-xs font-bold text-slate-400">
                {nights} {nights === 1 ? 'Night' : 'Nights'} • {totalAdults} Adults, {totalChildren} Children
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1 flex items-center gap-1">
                  <Calendar size={11} /> Check-In Date
                </label>
                <input
                  type="date"
                  required
                  value={arrivalDate}
                  onChange={(e) => setArrivalDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1 flex items-center gap-1">
                  <Calendar size={11} /> Check-Out Date
                </label>
                <input
                  type="date"
                  required
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Meal Plan</label>
                <select
                  value={mealPlan}
                  onChange={(e) => setMealPlan(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                >
                  <option value="EP">EP (Room Only)</option>
                  <option value="CP">CP (With Breakfast)</option>
                  <option value="MAP">MAP (Breakfast + Dinner)</option>
                  <option value="AP">AP (All Meals)</option>
                </select>
              </div>
            </div>

            {/* Room Picker */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={roomSearch}
                  onChange={(e) => setRoomSearch(e.target.value)}
                  placeholder="Filter rooms by number or type..."
                  className="w-full sm:w-64 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
                {selectedRooms.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedRooms([])}
                    className="text-[11px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear Selected ({selectedRooms.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-44 overflow-y-auto pr-1">
                {availableRooms.map((room) => {
                  const isSelected = selectedRooms.some((r) => r.roomId === room.id);
                  const isOccupied = room.status === 'OCCUPIED';
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => toggleRoom(room)}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-sm'
                          : isOccupied
                          ? 'bg-slate-950/60 border-slate-800 text-slate-500 opacity-70 hover:opacity-100'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black">Rm {room.roomNumber}</span>
                        {isSelected && <CheckCircle2 size={13} className="text-emerald-400" />}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{room.roomTypeName}</div>
                      <div className="text-[10px] font-bold text-emerald-400 mt-0.5">
                        ₹{Number(room.baseRate || 0).toLocaleString('en-IN')}/nt
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Per-room Rate / Occupancy Editor */}
              {selectedRooms.length > 0 && (
                <div className="mt-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Selected Rooms Configuration
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {selectedRooms.map((sr) => (
                      <div
                        key={sr.roomId}
                        className="grid grid-cols-12 gap-2 items-center bg-slate-900/70 px-2.5 py-1.5 rounded-lg text-xs"
                      >
                        <div className="col-span-4 font-bold text-white truncate">
                          Rm {sr.roomNumber} <span className="text-slate-400 font-normal">({sr.roomTypeName})</span>
                        </div>
                        <div className="col-span-3 flex items-center gap-1">
                          <span className="text-[10px] text-slate-400">₹</span>
                          <input
                            type="number"
                            min={0}
                            value={sr.ratePerNight}
                            onChange={(e) => updateRoomField(sr.roomId, 'ratePerNight', Number(e.target.value))}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                          />
                        </div>
                        <div className="col-span-2 flex items-center gap-1">
                          <span className="text-[10px] text-slate-400">Ad:</span>
                          <input
                            type="number"
                            min={1}
                            value={sr.adults}
                            onChange={(e) => updateRoomField(sr.roomId, 'adults', Number(e.target.value))}
                            className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                          />
                        </div>
                        <div className="col-span-2 flex items-center gap-1">
                          <span className="text-[10px] text-slate-400">Ch:</span>
                          <input
                            type="number"
                            min={0}
                            value={sr.children}
                            onChange={(e) => updateRoomField(sr.roomId, 'children', Number(e.target.value))}
                            className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                          />
                        </div>
                        <div className="col-span-1 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedRooms((prev) => prev.filter((r) => r.roomId !== sr.roomId))
                            }
                            className="text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. Group Members & Room Assignment */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-violet-400">
                <Users size={14} />
                <span>4. Group Members &amp; Room Assignment ({members.length})</span>
              </div>
              <div className="flex items-center gap-2">
                {selectedRooms.length > 0 && (
                  <button
                    type="button"
                    onClick={autoCreateMemberSlotsForRooms}
                    className="px-3 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <BedDouble size={12} /> Fill Remaining Rooms
                  </button>
                )}
                <button
                  type="button"
                  onClick={addMemberRow}
                  className="px-3 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12} /> Add Member
                </button>
              </div>
            </div>

            {/* Room-wise Assignment Overview */}
            {selectedRooms.length > 0 && (
              <div className="flex flex-wrap gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
                {selectedRooms.map((r) => {
                  const isLeaderHere = leaderRoom === r.roomNumber;
                  const roomMembers = members
                    .filter((m) => m.roomLabel === r.roomNumber && m.name.trim())
                    .map((m) => m.name.trim());
                  const hasOccupant = isLeaderHere || roomMembers.length > 0;
                  return (
                    <div
                      key={r.roomId}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                        hasOccupant
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                      }`}
                    >
                      <span className="font-black">Rm {r.roomNumber}:</span>
                      {isLeaderHere && (
                        <span className="text-amber-300 font-bold">
                          👑 {leaderFirstName.trim() || 'Leader'}
                          {roomMembers.length > 0 ? ',' : ''}
                        </span>
                      )}
                      {roomMembers.length > 0 ? (
                        <span className="text-slate-200 font-medium">{roomMembers.join(', ')}</span>
                      ) : !isLeaderHere ? (
                        <span className="text-amber-400/80 italic">Unassigned</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {members.length === 0 ? (
              <p className="text-xs text-slate-500">
                Click &ldquo;Fill Remaining Rooms&rdquo; or &ldquo;Add Member&rdquo; to assign guests, phone numbers &amp; ID proofs to each selected room.
              </p>
            ) : (
              <div className="space-y-2">
                {members.map((m, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-950/70 p-2 rounded-xl border border-slate-800">
                    <input
                      type="text"
                      placeholder="Member Name"
                      value={m.name}
                      onChange={(e) => updateMemberRow(idx, 'name', e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <input
                      type="tel"
                      placeholder="Phone"
                      value={m.phone}
                      onChange={(e) => updateMemberRow(idx, 'phone', e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <select
                      value={m.idType}
                      onChange={(e) => updateMemberRow(idx, 'idType', e.target.value)}
                      className="sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    >
                      <option value="Aadhaar Card">Aadhaar</option>
                      <option value="Passport">Passport</option>
                      <option value="Driving License">DL</option>
                      <option value="Voter ID">Voter ID</option>
                    </select>
                    <input
                      type="text"
                      placeholder="ID Number"
                      value={m.idNumber}
                      onChange={(e) => updateMemberRow(idx, 'idNumber', e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    {selectedRooms.length > 0 ? (
                      <select
                        value={m.roomLabel}
                        onChange={(e) => updateMemberRow(idx, 'roomLabel', e.target.value)}
                        className="sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-900 border border-violet-500/40 text-xs text-white font-bold outline-none"
                      >
                        <option value="">-- Room --</option>
                        {selectedRooms.map((r) => (
                          <option key={r.roomId} value={r.roomNumber}>
                            Rm {r.roomNumber} ({r.roomTypeName})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="Room #"
                        value={m.roomLabel}
                        onChange={(e) => updateMemberRow(idx, 'roomLabel', e.target.value)}
                        className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                      />
                    )}
                    <div className="sm:col-span-1 flex items-center justify-center gap-1">
                      {m.photoUrl ? (
                        <div className="relative group">
                          <img
                            src={m.photoUrl}
                            alt={m.name || 'Member'}
                            className="w-7 h-7 rounded-md object-cover border border-violet-400/50"
                          />
                          <button
                            type="button"
                            onClick={() => updateMemberRow(idx, 'photoUrl', '')}
                            title="Remove photo"
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <label
                          title="Upload Member Photo / ID"
                          className="p-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-300 cursor-pointer flex items-center justify-center"
                        >
                          <Camera size={13} />
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleImageFileSelect(e, (url) => updateMemberRow(idx, 'photoUrl', url))
                            }
                          />
                        </label>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeMemberRow(idx)}
                      className="sm:col-span-1 flex justify-center text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. Extras & Add-ons */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                <Sparkles size={14} />
                <span>5. Extras &amp; Add-ons (Beds, Guests, Custom Charges)</span>
              </div>
              <button
                type="button"
                onClick={() => setExtraItems((prev) => [...prev, { name: '', qty: 1, price: 0 }])}
                className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} /> Add Extra Item
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Extra Beds (Qty)</label>
                <input
                  type="number"
                  min={0}
                  value={extraBedsCount}
                  onChange={(e) => setExtraBedsCount(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Bed Rate / Night (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={extraBedRate}
                  onChange={(e) => setExtraBedRate(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Extra Adults (Qty)</label>
                <input
                  type="number"
                  min={0}
                  value={extraAdultsCount}
                  onChange={(e) => setExtraAdultsCount(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Adult Rate / Night (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={extraAdultRate}
                  onChange={(e) => setExtraAdultRate(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
            </div>

            {extraItems.length > 0 && (
              <div className="space-y-2 pt-1">
                {extraItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-950/70 p-2 rounded-xl border border-slate-800">
                    <input
                      type="text"
                      placeholder="Extra item (e.g. Bonfire, Airport Pickup, Hall)"
                      value={it.name}
                      onChange={(e) =>
                        setExtraItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      className="col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      placeholder="Qty"
                      value={it.qty}
                      onChange={(e) =>
                        setExtraItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, qty: Math.max(1, Number(e.target.value)) } : row))
                        )
                      }
                      className="col-span-2 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Price ₹"
                      value={it.price}
                      onChange={(e) =>
                        setExtraItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, price: Math.max(0, Number(e.target.value)) } : row))
                        )
                      }
                      className="col-span-3 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setExtraItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {extrasTotal > 0 && (
              <div className="text-right text-xs font-bold text-amber-300">
                Extras Subtotal: ₹{extrasTotal.toLocaleString('en-IN')}
              </div>
            )}
          </div>

          {/* 6. Billing, Discount & Advance */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-400">
              <CreditCard size={14} />
              <span>6. Group Billing &amp; Advance Payment</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Group Discount (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Advance Paid (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={advanceAmount}
                  onChange={(e) => setAdvanceAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">Payment Mode</label>
                <select
                  value={advancePaymentMode}
                  onChange={(e) => setAdvancePaymentMode(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI / QR</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
                </select>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-center">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Total:</span>
                  <span className="font-bold text-white">₹{grandTotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-xs font-black text-emerald-400 mt-0.5">
                  <span>Balance Due:</span>
                  <span>₹{balanceDue.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">Special Requests / Notes</label>
              <input
                type="text"
                value={specialNotes}
                onChange={(e) => setSpecialNotes(e.target.value)}
                placeholder="e.g. Adjacent rooms on same floor, welcome drinks, early check-in..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
              />
            </div>
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-cyan-600/25 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Users size={14} />}
              <span>
                {submitting
                  ? editingBooking
                    ? 'Updating Group Booking...'
                    : 'Creating Group Booking...'
                  : editingBooking
                  ? `Update Group Booking (${selectedRooms.length} Rooms)`
                  : `Confirm Group Booking (${selectedRooms.length} Rooms)`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
