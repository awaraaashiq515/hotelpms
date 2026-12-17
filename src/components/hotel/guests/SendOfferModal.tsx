'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Send,
  Sparkles,
  MessageCircle,
  Mail,
  Plus,
  Trash2,
  Loader2,
  Users,
  Search,
  CheckCircle2,
  Tag,
  Save,
  BedDouble,
  Eye,
  Settings2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { toast } from 'sonner';

interface MetaTemplateSummary {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  paramCount: number;
}

interface HotelRoomOffer {
  id: string;
  title: string;
  roomTypeId: string;
  roomCategory: string;
  roomNumber: string;
  discountText: string;
  perks: string[];
  couponCode: string;
  validTill: string;
}

interface RoomTypeOption {
  id: string;
  name: string;
  baseRate: number;
}

interface RoomOption {
  id: string;
  roomNumber: string;
  roomTypeId: string;
}

interface TargetGuest {
  id: string;
  firstName: string;
  lastName?: string;
  mobile?: string;
  email?: string;
  segment?: string;
}

interface SendOfferModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedGuests?: TargetGuest[];
  allGuests?: TargetGuest[];
}

const DEFAULT_PERK_CHIPS = [
  'Free Breakfast',
  'Free WiFi',
  'Welcome Drink',
  'Early Check-In',
  'Late Check-Out',
  'Free Parking',
  'Dinner Included',
  'Spa 20% Off',
];

export function SendOfferModal({
  isOpen,
  onClose,
  selectedGuests = [],
  allGuests = [],
}: SendOfferModalProps) {
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingOffer, setSavingOffer] = useState(false);
  const [showMetaAdvanced, setShowMetaAdvanced] = useState(false);

  const [hotelName, setHotelName] = useState('Our Hotel');
  const [hotelPhone, setHotelPhone] = useState('');
  const [metaTemplates, setMetaTemplates] = useState<MetaTemplateSummary[]>([]);

  // Room Offers + Property Room Types & Rooms
  const [offers, setOffers] = useState<HotelRoomOffer[]>([]);
  const [activeOfferId, setActiveOfferId] = useState<string>('');
  const [showCreateOffer, setShowCreateOffer] = useState(false);
  const [roomTypes, setRoomTypes] = useState<RoomTypeOption[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);

  // Active Offer Fields
  const [offerTitle, setOfferTitle] = useState('Weekend Deluxe Getaway');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [roomCategory, setRoomCategory] = useState('All Room Categories');
  const [roomNumber, setRoomNumber] = useState('Any Available Room');
  const [discountText, setDiscountText] = useState('20% OFF');
  const [selectedPerks, setSelectedPerks] = useState<string[]>(['Free Breakfast', 'Free WiFi']);
  const [customPerkInput, setCustomPerkInput] = useState('');
  const [couponCode, setCouponCode] = useState('WEEKEND20');
  const [validTill, setValidTill] = useState('31 Dec 2026');

  // Target audience
  const [targetMode, setTargetMode] = useState<'SINGLE' | 'SEGMENT'>('SINGLE');
  const [pickedGuests, setPickedGuests] = useState<TargetGuest[]>([]);
  const [guestSearch, setGuestSearch] = useState('');
  const [targetGroup, setTargetGroup] = useState<'ALL' | 'VIP' | 'CORPORATE' | 'LOYALTY' | 'REGULAR'>('ALL');
  const [channel, setChannel] = useState<'WHATSAPP' | 'EMAIL' | 'BOTH'>('WHATSAPP');

  // Meta Template fields (pre-configured for hotel_room_offer)
  const [metaTemplateName, setMetaTemplateName] = useState('hotel_room_offer');
  const [metaLanguageCode, setMetaLanguageCode] = useState('en');

  const applyOffer = (o: HotelRoomOffer) => {
    setActiveOfferId(o.id);
    setOfferTitle(o.title);
    setRoomTypeId(o.roomTypeId || '');
    setRoomCategory(o.roomCategory || 'All Room Categories');
    setRoomNumber(o.roomNumber || 'Any Available Room');
    setDiscountText(o.discountText || '');
    setSelectedPerks(Array.isArray(o.perks) ? o.perks : []);
    setCouponCode(o.couponCode || '');
    setValidTill(o.validTill || '');
  };

  const fetchData = async () => {
    setLoadingMeta(true);
    try {
      const res = await fetch('/api/hotel/guests/send-offer');
      const d = await res.json();
      if (d?.success && d.data) {
        setHotelName(d.data.hotelName || 'Our Hotel');
        setHotelPhone(d.data.hotelPhone || '');
        setMetaTemplates(d.data.metaTemplates || []);
        setRoomTypes(d.data.roomTypes || []);
        setRooms(d.data.rooms || []);
        const loadedOffers: HotelRoomOffer[] = d.data.offers || [];
        setOffers(loadedOffers);
        if (loadedOffers.length > 0 && !activeOfferId) {
          applyOffer(loadedOffers[0]);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoadingMeta(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setPickedGuests(selectedGuests.length > 0 ? selectedGuests : []);
    setTargetMode('SINGLE');
    setGuestSearch('');
    fetchData();
  }, [isOpen, selectedGuests]);

  const handleSaveOffer = async () => {
    if (!offerTitle.trim()) {
      toast.error('Please enter an Offer Title.');
      return;
    }
    setSavingOffer(true);
    try {
      const newOffer: HotelRoomOffer = {
        id: `offer-${Date.now()}`,
        title: offerTitle.trim(),
        roomTypeId,
        roomCategory: roomCategory || 'All Room Categories',
        roomNumber: roomNumber || 'Any Available Room',
        discountText: discountText.trim() || 'Special Offer',
        perks: selectedPerks,
        couponCode: couponCode.trim(),
        validTill: validTill.trim(),
      };
      const nextOffers = [newOffer, ...offers];
      const res = await fetch('/api/hotel/guests/send-offer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offers: nextOffers }),
      });
      const json = await res.json();
      if (json.success) {
        setOffers(json.data.offers);
        applyOffer(newOffer);
        setShowCreateOffer(false);
        toast.success('Room offer saved!');
      } else {
        toast.error(json.message || 'Failed to save offer');
      }
    } catch {
      toast.error('Network error while saving offer');
    } finally {
      setSavingOffer(false);
    }
  };

  const handleDeleteOffer = async (id: string) => {
    const nextOffers = offers.filter((o) => o.id !== id);
    try {
      const res = await fetch('/api/hotel/guests/send-offer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offers: nextOffers }),
      });
      const json = await res.json();
      if (json.success) {
        setOffers(json.data.offers);
        if (activeOfferId === id && json.data.offers.length > 0) {
          applyOffer(json.data.offers[0]);
        }
        toast.success('Offer deleted');
      }
    } catch {
      toast.error('Failed to delete offer');
    }
  };

  const togglePerk = (perk: string) => {
    setSelectedPerks((prev) =>
      prev.includes(perk) ? prev.filter((p) => p !== perk) : [...prev, perk]
    );
  };

  const addCustomPerk = () => {
    const p = customPerkInput.trim();
    if (!p) return;
    if (!selectedPerks.includes(p)) {
      setSelectedPerks((prev) => [...prev, p]);
    }
    setCustomPerkInput('');
  };

  const toggleGuestPick = (g: TargetGuest) => {
    setPickedGuests((prev) =>
      prev.some((x) => x.id === g.id) ? prev.filter((x) => x.id !== g.id) : [...prev, g]
    );
  };

  const filteredSearchGuests = useMemo(() => {
    const q = guestSearch.trim().toLowerCase();
    const list = allGuests || [];
    if (!q) return list.slice(0, 8);
    return list
      .filter((g) => {
        const name = `${g.firstName || ''} ${g.lastName || ''}`.toLowerCase();
        return (
          name.includes(q) ||
          (g.mobile || '').toLowerCase().includes(q) ||
          (g.email || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [allGuests, guestSearch]);

  const filteredRoomsForCategory = useMemo(() => {
    if (!roomTypeId) return rooms;
    return rooms.filter((r) => r.roomTypeId === roomTypeId);
  }, [rooms, roomTypeId]);

  const sampleGuestName =
    pickedGuests[0]
      ? `${pickedGuests[0].firstName} ${pickedGuests[0].lastName || ''}`.trim()
      : 'Guest';
  const perksSummary = selectedPerks.length > 0 ? selectedPerks.join(', ') : 'Standard Amenities';

  const humanPreviewMessage = `Hello ${sampleGuestName}! Special offer from ${hotelName}: ${offerTitle} (${discountText || 'Special Deal'}) on ${roomCategory}${roomNumber && roomNumber !== 'Any Available Room' ? ` (${roomNumber})` : ''}. Included: ${perksSummary}. Use code ${couponCode || 'DIRECT'} (Valid till ${validTill || 'Limited Time'}). Call ${hotelPhone || 'Front Desk'} to book!`;

  const handleSendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetMode === 'SINGLE' && pickedGuests.length === 0) {
      toast.error('Please search and select at least one customer.');
      return;
    }
    if ((channel === 'WHATSAPP' || channel === 'BOTH') && !metaTemplateName.trim()) {
      toast.error('Please enter your Meta Approved Template Name in WhatsApp Template Settings.');
      setShowMetaAdvanced(true);
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/hotel/guests/send-offer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestIds: targetMode === 'SINGLE' ? pickedGuests.map((g) => g.id) : undefined,
          targetGroup: targetMode === 'SEGMENT' ? targetGroup : undefined,
          channel,
          metaTemplateName: metaTemplateName.trim(),
          metaLanguageCode: metaLanguageCode.trim() || 'en',
          // Standard 7 variables for Meta template:
          // {{1}} Guest Name, {{2}} Hotel Name, {{3}} Offer & Room, {{4}} Discount & Perks, {{5}} Coupon Code, {{6}} Valid Till, {{7}} Hotel Contact Number
          metaParameters: [
            '{GUEST_NAME}',
            '{HOTEL_NAME}',
            '{OFFER_TITLE} ({ROOM_CATEGORY})',
            '{DISCOUNT} | Included: {PERKS}',
            '{COUPON_CODE}',
            '{VALID_TILL}',
            '{HOTEL_PHONE}',
          ],
          offerTitle,
          roomCategory,
          roomNumber,
          perksText: perksSummary,
          subject: `${offerTitle} — ${discountText || 'Special Offer'} at ${hotelName}`,
          message:
            'Hello {GUEST_NAME}! Enjoy {OFFER_TITLE} ({DISCOUNT}) on {ROOM_CATEGORY} ({ROOM_NUMBER}) at {HOTEL_NAME}. Included: {PERKS}. Use code {COUPON_CODE} (Valid till {VALID_TILL}).',
          couponCode,
          discountText,
          validTill,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        if (json.data?.quotaExhausted) {
          toast.warning(json.message);
        } else if ((json.data?.sentWhatsApp || 0) === 0 && (json.data?.sentEmail || 0) === 0) {
          toast.error(json.message || 'Could not send message. Check Meta template name & credentials.');
        } else {
          toast.success(json.message);
          onClose();
        }
      } else {
        toast.error(json.message || json.error || 'Failed to send offer');
      }
    } catch {
      toast.error('Network error while sending offer');
    } finally {
      setSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#0b1120] border border-slate-800 rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-[#0b1120]/95 backdrop-blur z-10">
          <div>
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-400">
              <Sparkles size={14} /> Guest Offers
            </div>
            <h2 className="text-xl font-black text-white mt-0.5">Send Room Offer to Guest</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSendOffer} className="p-5 sm:p-6 space-y-5">
          {/* 1. Select or Create Room Offer */}
          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-black text-white flex items-center gap-1.5">
                <Tag size={14} className="text-amber-400" /> 1. Choose or Create Offer
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateOffer((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1"
              >
                <Plus size={13} /> {showCreateOffer ? 'Close Builder' : 'New Offer'}
              </button>
            </div>

            {offers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {offers.map((o) => {
                  const active = activeOfferId === o.id;
                  return (
                    <div
                      key={o.id}
                      onClick={() => applyOffer(o)}
                      className={`p-3 rounded-2xl border cursor-pointer transition-all relative group ${
                        active
                          ? 'border-amber-400 bg-amber-950/30 ring-1 ring-amber-500/40'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black text-white truncate">{o.title}</span>
                        {offers.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteOffer(o.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 text-rose-400 hover:text-rose-300 p-0.5"
                            title="Delete offer"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-emerald-400 mt-0.5">
                        {o.discountText} · <span className="text-cyan-300">{o.roomCategory}</span>
                      </div>
                      {o.perks.length > 0 && (
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          + {o.perks.join(', ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {showCreateOffer && (
              <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Offer Name *</label>
                    <input
                      type="text"
                      value={offerTitle}
                      onChange={(e) => setOfferTitle(e.target.value)}
                      placeholder="e.g. Monsoon Deluxe Deal"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Room Category</label>
                    <select
                      value={roomTypeId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setRoomTypeId(id);
                        const found = roomTypes.find((rt) => rt.id === id);
                        setRoomCategory(found ? found.name : 'All Room Categories');
                        setRoomNumber('Any Available Room');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="">All Room Categories</option>
                      {roomTypes.map((rt) => (
                        <option key={rt.id} value={rt.id}>
                          {rt.name} (₹{rt.baseRate}/night)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Room No. (Optional)</label>
                    <select
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="Any Available Room">Any Available Room</option>
                      {filteredRoomsForCategory.map((rm) => (
                        <option key={rm.id} value={`Room ${rm.roomNumber}`}>
                          Room {rm.roomNumber}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Discount / Rate</label>
                    <input
                      type="text"
                      value={discountText}
                      onChange={(e) => setDiscountText(e.target.value)}
                      placeholder="e.g. 20% OFF"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Coupon Code</label>
                    <input
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      placeholder="e.g. DELUXE20"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Valid Till</label>
                    <input
                      type="text"
                      value={validTill}
                      onChange={(e) => setValidTill(e.target.value)}
                      placeholder="e.g. 31 Dec 2026"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-slate-400">
                    Free Perks Included With Room
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(new Set([...DEFAULT_PERK_CHIPS, ...selectedPerks])).map((perk) => {
                      const active = selectedPerks.includes(perk);
                      return (
                        <button
                          key={perk}
                          type="button"
                          onClick={() => togglePerk(perk)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                            active
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {perk}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customPerkInput}
                      onChange={(e) => setCustomPerkInput(e.target.value)}
                      placeholder="Other perk (e.g. Airport Pickup)..."
                      className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={addCustomPerk}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      disabled={savingOffer}
                      onClick={handleSaveOffer}
                      className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1"
                    >
                      {savingOffer ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                      Save Offer
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. Customer & Channel */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2.5">
              <label className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Users size={13} className="text-indigo-400" /> 2. Select Customer(s)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetMode('SINGLE')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold ${
                    targetMode === 'SINGLE' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  Single Customer
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('SEGMENT')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold ${
                    targetMode === 'SEGMENT' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  All / Group
                </button>
              </div>

              {targetMode === 'SINGLE' ? (
                <div className="space-y-2">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={guestSearch}
                      onChange={(e) => setGuestSearch(e.target.value)}
                      placeholder="Search name or phone..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none focus:border-indigo-500"
                    />
                  </div>

                  {pickedGuests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {pickedGuests.map((g) => (
                        <span
                          key={g.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-600/25 border border-indigo-500/40 text-indigo-200 text-[11px] font-bold"
                        >
                          {g.firstName} {g.lastName || ''}
                          <button type="button" onClick={() => toggleGuestPick(g)} className="hover:text-white">
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                    {filteredSearchGuests.map((g) => {
                      const isPicked = pickedGuests.some((x) => x.id === g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => toggleGuestPick(g)}
                          className={`w-full text-left px-3 py-1.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                            isPicked
                              ? 'bg-indigo-600/20 border border-indigo-500/40 text-white'
                              : 'bg-slate-950/70 hover:bg-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="truncate font-semibold">
                            {g.firstName} {g.lastName || ''}{' '}
                            <span className="text-slate-400 font-mono text-[11px]">{g.mobile || g.email || ''}</span>
                          </span>
                          {isPicked && <CheckCircle2 size={13} className="text-indigo-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <select
                  value={targetGroup}
                  onChange={(e) => setTargetGroup(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-bold"
                >
                  <option value="ALL">All Guests</option>
                  <option value="VIP">VIP Guests Only</option>
                  <option value="LOYALTY">Loyalty Members</option>
                  <option value="CORPORATE">Corporate Guests</option>
                  <option value="REGULAR">Regular Guests</option>
                </select>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
              <label className="text-xs font-black uppercase tracking-wider text-slate-400">
                3. Send Via
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setChannel('WHATSAPP')}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    channel === 'WHATSAPP' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <MessageCircle size={14} /> WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('EMAIL')}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    channel === 'EMAIL' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <Mail size={14} /> Email
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('BOTH')}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    channel === 'BOTH' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  Both
                </button>
              </div>

              {/* Clean Message Preview */}
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                  <Eye size={11} /> Message Preview
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{humanPreviewMessage}</p>
              </div>
            </div>
          </div>

          {/* Collapsible Meta Template Settings */}
          {(channel === 'WHATSAPP' || channel === 'BOTH') && (
            <div className="rounded-2xl bg-slate-900/40 border border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMetaAdvanced((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-400 hover:text-white"
              >
                <span className="flex items-center gap-1.5">
                  <Settings2 size={13} className="text-emerald-400" />
                  Meta WhatsApp Template: <span className="font-mono text-emerald-300">{metaTemplateName}</span> ({metaLanguageCode})
                </span>
                {showMetaAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showMetaAdvanced && (
                <div className="p-4 pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {metaTemplates.length > 0 && (
                    <div className="sm:col-span-3 flex flex-wrap gap-1.5">
                      {metaTemplates.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setMetaTemplateName(t.name);
                            setMetaLanguageCode(t.language || 'en');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                            metaTemplateName === t.name
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : 'bg-slate-950 border-slate-700 text-slate-300'
                          }`}
                        >
                          {t.name} ({t.language})
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Meta Template Name</label>
                    <input
                      type="text"
                      value={metaTemplateName}
                      onChange={(e) => setMetaTemplateName(e.target.value)}
                      placeholder="hotel_room_offer"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Language</label>
                    <input
                      type="text"
                      value={metaLanguageCode}
                      onChange={(e) => setMetaLanguageCode(e.target.value)}
                      placeholder="en"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:opacity-95 text-slate-950 font-black text-xs flex items-center gap-2 disabled:opacity-50"
            >
              {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {sending ? 'Sending...' : 'Send Offer Now'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
