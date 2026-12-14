'use client';

import { useState, useEffect } from 'react';
import { Loader2, CheckCircle2, Send, Shirt, Plus, Minus, Tag, Clock, Search, Package, X } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import DashboardSubpage from '@/components/room-portal/DashboardSubpage';

const REQUEST_TYPES = [
  { id: 'CLEANING', emoji: '🧹', label: 'Room Cleaning', desc: 'Full room cleaning service' },
  { id: 'TOWELS', emoji: '🛁', label: 'Fresh Towels', desc: 'Replace or add towels' },
  { id: 'AMENITIES', emoji: '🧴', label: 'Toiletries', desc: 'Shampoo, soap, toothbrush...' },
  { id: 'BEDDING', emoji: '🛏️', label: 'Fresh Bedding', desc: 'Change bed sheets & pillows' },
  { id: 'LAUNDRY', emoji: '👕', label: 'Laundry', desc: 'Collect laundry for cleaning' },
  { id: 'TEA_COFFEE', emoji: '☕', label: 'Tea & Coffee', desc: 'Kettle, tea bags, coffee & sugar' },
  { id: 'HEATER', emoji: '🔥', label: 'Room Heater', desc: 'Heater, blower & extra blanket' },
  { id: 'WATER', emoji: '💧', label: 'Drinking Water', desc: 'Extra water bottles' },
  { id: 'DND', emoji: '🚫', label: 'Do Not Disturb', desc: 'Set DND for your room' },
  { id: 'OTHER', emoji: '📋', label: 'Other Request', desc: 'Custom request' },
];

const DEFAULT_LAUNDRY_MENU = [
  { id: '1', name: "Men's Shirt (Formal / Casual)", category: "Men's Clothing", serviceType: "Wash & Iron", price: 60, turnaround: "Same Day" },
  { id: '2', name: "T-Shirt / Polo", category: "Men's Clothing", serviceType: "Wash & Iron", price: 50, turnaround: "Same Day" },
  { id: '3', name: "Trousers / Jeans", category: "Men's Clothing", serviceType: "Wash & Iron", price: 80, turnaround: "Same Day" },
  { id: '4', name: "Men's Suit (2-Piece)", category: "Dry Cleaning", serviceType: "Dry Clean & Press", price: 300, turnaround: "24 Hours" },
  { id: '5', name: "Kurta Pyjama Set", category: "Men's Clothing", serviceType: "Wash & Iron", price: 120, turnaround: "Same Day" },
  { id: '6', name: "Saree (Cotton / Silk)", category: "Women's Clothing", serviceType: "Dry Clean & Press", price: 220, turnaround: "24 Hours" },
  { id: '7', name: "Ladies Salwar Suit", category: "Women's Clothing", serviceType: "Wash & Iron", price: 120, turnaround: "Same Day" },
  { id: '8', name: "Double Bed Sheet", category: "Linen & Bedding", serviceType: "Wash & Fold", price: 80, turnaround: "Same Day" },
  { id: '9', name: "Bath Towel (Large)", category: "Linen & Bedding", serviceType: "Wash & Soften", price: 50, turnaround: "Same Day" },
  { id: '10', name: "Heavy Blanket / Quilt", category: "Dry Cleaning", serviceType: "Deep Clean", price: 350, turnaround: "48 Hours" },
];

export default function HousekeepingPage() {
  const [selected, setSelected] = useState<string>('');
  const [priority, setPriority] = useState<'URGENT' | 'NORMAL'>('NORMAL');
  const [notes, setNotes] = useState('');
  const [contactMobile, setContactMobile] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Laundry Menu & Selections
  const [laundryMenu, setLaundryMenu] = useState<any[]>(DEFAULT_LAUNDRY_MENU);
  const [laundrySelections, setLaundrySelections] = useState<Record<string, number>>({});
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Housekeeping Inventory & Room Extras (Blower, Heater, Towels, Toiletries, Custom)
  const [hkItems, setHkItems] = useState<Array<{ id: string; name: string; unit: string; itemType: string; source: string }>>([]);
  const [hkSelections, setHkSelections] = useState<Record<string, number>>({});
  const [hkSearch, setHkSearch] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [customItemQty, setCustomItemQty] = useState(1);
  const [customItems, setCustomItems] = useState<Array<{ id: string; name: string; qty: number }>>([]);

  useEffect(() => {
    const saved = localStorage.getItem('room_portal_guest_mobile') || '';
    if (saved) setContactMobile(saved);
  }, []);

  useEffect(() => {
    fetch('/api/hotel/laundry/menu', {
      headers: { Authorization: `Bearer ${localStorage.getItem('room_portal_token') || ''}` },
    })
      .then((res) => res.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setLaundryMenu(json.data);
        }
      })
      .catch(() => {});

    const token = localStorage.getItem('room_portal_token') || '';
    if (token) {
      fetch('/api/room-portal/housekeeping-items', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then((res) => res.json())
        .then((json) => {
          if (json.success && Array.isArray(json.data)) {
            setHkItems(json.data);
          }
        })
        .catch(() => {});
    }
  }, []);

  const totalLaundryItems = Object.values(laundrySelections).reduce((sum, count) => sum + count, 0);
  const totalLaundryCost = Object.entries(laundrySelections).reduce((sum, [id, count]) => {
    const item = laundryMenu.find((m) => m.id === id);
    return sum + (item ? item.price * count : 0);
  }, 0);

  const handleUpdateQty = (itemId: string, delta: number) => {
    setLaundrySelections((prev) => {
      const current = prev[itemId] || 0;
      const next = Math.max(0, current + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const totalHkSelectedCount =
    Object.values(hkSelections).reduce((sum, c) => sum + c, 0) +
    customItems.reduce((sum, c) => sum + c.qty, 0);

  const handleUpdateHkQty = (itemId: string, delta: number) => {
    setHkSelections((prev) => {
      const next = Math.max(0, (prev[itemId] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const handleAddCustomItem = () => {
    const trimmed = customItemName.trim();
    if (!trimmed) {
      toast.error('Please enter an item name (e.g. Room Heater, Blower, Iron).');
      return;
    }
    setCustomItems((prev) => [
      ...prev,
      { id: `custom-${Date.now()}`, name: trimmed, qty: Math.max(1, customItemQty) },
    ]);
    setCustomItemName('');
    setCustomItemQty(1);
  };

  const handleSubmit = async () => {
    if (!selected && totalHkSelectedCount === 0) {
      toast.error('Please select a request type or choose items from inventory.');
      return;
    }
    setLoading(true);
    try {
      const token = localStorage.getItem('room_portal_token') || '';
      const effectiveCategory = selected || 'AMENITIES';

      // Format laundry details if laundry was selected
      let itemsDetail = '';
      let itemsPayload: any[] = [];
      if (effectiveCategory === 'LAUNDRY' && totalLaundryItems > 0) {
        itemsPayload = Object.entries(laundrySelections).map(([id, qty]) => {
          const item = laundryMenu.find((m) => m.id === id);
          return {
            id,
            name: item?.name || 'Laundry Item',
            qty,
            price: item?.price || 0,
          };
        });
        itemsDetail = itemsPayload.map((i) => `${i.name} (x${i.qty})`).join(', ');
      }

      // Format Housekeeping Inventory + Custom Items requested
      const requestedHkItems = [
        ...Object.entries(hkSelections).map(([id, qty]) => {
          const found = hkItems.find((it) => it.id === id);
          return { id, name: found?.name || 'Item', qty };
        }),
        ...customItems.map((c) => ({ id: c.id, name: c.name, qty: c.qty })),
      ];
      const hkItemsSummary = requestedHkItems.map((i) => `${i.name} x${i.qty}`).join(', ');
      const combinedNotes = [
        hkItemsSummary ? `Items Requested: ${hkItemsSummary}` : '',
        notes.trim() ? notes.trim() : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const cleanPhone = contactMobile.replace(/\D/g, '').slice(-10);
      if (cleanPhone) {
        localStorage.setItem('room_portal_guest_mobile', cleanPhone);
      }

      const res = await fetch('/api/room-portal/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type: effectiveCategory === 'LAUNDRY' ? 'LAUNDRY' : 'HOUSEKEEPING',
          category: effectiveCategory,
          notes: combinedNotes,
          priority,
          guestMobile: cleanPhone || undefined,
          contactPhone: cleanPhone || undefined,
          itemsCount: totalLaundryItems > 0 ? totalLaundryItems : (totalHkSelectedCount || 1),
          amount: totalLaundryCost,
          items: itemsPayload.length > 0 ? itemsPayload : requestedHkItems,
          itemsDetail: itemsDetail || hkItemsSummary,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSubmitted(true);
        toast.success(
          selected === 'LAUNDRY' && totalLaundryCost > 0
            ? `Laundry order placed! Estimated bill: ₹${totalLaundryCost}`
            : 'Request submitted! Our team will attend to it shortly.'
        );
      } else {
        toast.error(data.message || 'Failed to submit.');
      }
    } catch {
      toast.error('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const categories = ['ALL', ...Array.from(new Set(laundryMenu.map((m) => m.category))).filter(Boolean)];

  return (
    <>
      <Toaster richColors position="top-center" />
      <DashboardSubpage title="Housekeeping & Laundry" emoji="🧹" accentColor="rgba(34,211,238,0.4)">
        {submitted ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ fontSize: '72px', marginBottom: '20px' }}>✅</div>
            <h2 style={{ color: 'white', fontSize: '24px', fontWeight: 900, marginBottom: '12px' }}>Request Submitted!</h2>
            <p style={{ color: 'rgb(100,116,139)', fontSize: '16px', marginBottom: '32px' }}>
              Our housekeeping team will attend to your request shortly.
            </p>
            <button
              onClick={() => {
                setSubmitted(false);
                setSelected('');
                setNotes('');
                setLaundrySelections({});
                setHkSelections({});
                setCustomItems([]);
              }}
              style={{
                padding: '14px 32px',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(135deg, #22d3ee, #3b82f6)',
                color: 'white',
                fontSize: '15px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Submit Another Request
            </button>
          </div>
        ) : (
          <div>
            {/* Request type grid */}
            <p
              style={{
                color: 'rgb(100,116,139)',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '2px',
                marginBottom: '16px',
              }}
            >
              Select Request Type
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3 mb-7">
              {REQUEST_TYPES.map((type) => (
                <button
                  key={type.id}
                  onClick={() => setSelected((prev) => (prev === type.id ? '' : type.id))}
                  style={{
                    background:
                      selected === type.id
                        ? 'linear-gradient(135deg, rgba(34,211,238,0.2), rgba(59,130,246,0.1))'
                        : 'rgba(15,23,42,0.8)',
                    border: selected === type.id ? '2px solid rgba(34,211,238,0.6)' : '1px solid rgba(255,255,255,0.08)',
                    borderRadius: '16px',
                    padding: '20px 12px',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: selected === type.id ? '0 0 20px rgba(34,211,238,0.2)' : 'none',
                  }}
                >
                  <span style={{ fontSize: '32px' }}>{type.emoji}</span>
                  <p style={{ color: 'white', fontWeight: 800, fontSize: '13px', margin: 0, textAlign: 'center' }}>
                    {type.label}
                  </p>
                  <p style={{ color: 'rgb(100,116,139)', fontSize: '11px', margin: 0, textAlign: 'center' }}>
                    {type.desc}
                  </p>
                  {selected === type.id && <CheckCircle2 size={16} color="rgb(34,211,238)" />}
                </button>
              ))}
            </div>

            {/* ══ HOUSEKEEPING INVENTORY & ROOM EXTRAS (ALWAYS VISIBLE BELOW) ══ */}
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(34, 211, 238, 0.25)',
                borderRadius: '20px',
                padding: '18px',
                marginBottom: '24px',
              }}
            >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <div>
                    <h3 style={{ color: 'white', fontSize: '15px', fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Package size={17} color="#22d3ee" /> Housekeeping Inventory &amp; Room Extras
                    </h3>
                    <p style={{ color: '#94a3b8', fontSize: '12px', margin: '3px 0 0 0' }}>
                      Request towels, toiletries, water, room heater/blower, blanket, or add any custom item below.
                    </p>
                  </div>
                  {totalHkSelectedCount > 0 && (
                    <span style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      background: 'rgba(34, 211, 238, 0.18)',
                      border: '1px solid rgba(34, 211, 238, 0.45)',
                      color: '#22d3ee',
                      fontSize: '12px',
                      fontWeight: 900,
                    }}>
                      {totalHkSelectedCount} item(s) selected
                    </span>
                  )}
                </div>

                {/* Search inventory items */}
                <div style={{ position: 'relative', marginBottom: '12px' }}>
                  <Search size={14} color="#64748b" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                  <input
                    type="text"
                    value={hkSearch}
                    onChange={(e) => setHkSearch(e.target.value)}
                    placeholder="Search items (e.g. Heater, Blower, Towel, Soap, Pillow, Water...)"
                    style={{
                      width: '100%',
                      padding: '10px 12px 10px 36px',
                      borderRadius: '12px',
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: 'rgba(2, 6, 23, 0.7)',
                      color: 'white',
                      fontSize: '13px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* Items Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[280px] overflow-y-auto pr-1 mb-3.5">
                  {hkItems
                    .filter((it) => !hkSearch.trim() || it.name.toLowerCase().includes(hkSearch.trim().toLowerCase()))
                    .map((item) => {
                      const qty = hkSelections[item.id] || 0;
                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '10px 12px',
                            borderRadius: '12px',
                            background: qty > 0 ? 'rgba(34,211,238,0.1)' : 'rgba(255,255,255,0.03)',
                            border: qty > 0 ? '1px solid rgba(34,211,238,0.4)' : '1px solid rgba(255,255,255,0.08)',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '12.5px', fontWeight: 700, color: qty > 0 ? '#22d3ee' : '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {item.name}
                            </div>
                            <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>
                              {item.unit} · {item.source === 'INVENTORY' ? 'In Stock' : 'Room Extra'}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                            <button
                              type="button"
                              onClick={() => handleUpdateHkQty(item.id, -1)}
                              style={{ width: '26px', height: '26px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              <Minus size={12} />
                            </button>
                            <span style={{ minWidth: '18px', textAlign: 'center', fontSize: '13px', fontWeight: 900, color: qty > 0 ? '#fff' : '#64748b' }}>
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateHkQty(item.id, 1)}
                              style={{ width: '26px', height: '26px', borderRadius: '8px', border: '1px solid rgba(34,211,238,0.45)', background: 'rgba(34,211,238,0.18)', color: '#22d3ee', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Add Custom Item (if not in inventory) */}
                <div style={{
                  borderTop: '1px dashed rgba(255,255,255,0.1)',
                  paddingTop: '12px',
                }}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>
                    + Need something else? (Blower, Room Heater, Adapter, etc.)
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      placeholder="Type custom item name..."
                      style={{
                        flex: 1,
                        minWidth: '180px',
                        padding: '9px 12px',
                        borderRadius: '10px',
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(2, 6, 23, 0.7)',
                        color: 'white',
                        fontSize: '13px',
                        outline: 'none',
                      }}
                    />
                    <input
                      type="number"
                      min={1}
                      value={customItemQty}
                      onChange={(e) => setCustomItemQty(Math.max(1, Number(e.target.value)))}
                      style={{
                        width: '64px',
                        padding: '9px 10px',
                        borderRadius: '10px',
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(2, 6, 23, 0.7)',
                        color: 'white',
                        fontSize: '13px',
                        fontWeight: 700,
                        textAlign: 'center',
                        outline: 'none',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomItem}
                      style={{
                        padding: '9px 16px',
                        borderRadius: '10px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #22d3ee, #0891b2)',
                        color: '#fff',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <Plus size={14} /> Add Item
                    </button>
                  </div>

                  {customItems.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
                      {customItems.map((ci) => (
                        <span
                          key={ci.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '5px 10px',
                            borderRadius: '999px',
                            background: 'rgba(34, 211, 238, 0.16)',
                            border: '1px solid rgba(34, 211, 238, 0.4)',
                            color: '#cffafe',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          {ci.name} ×{ci.qty}
                          <button
                            type="button"
                            onClick={() => setCustomItems((prev) => prev.filter((x) => x.id !== ci.id))}
                            style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0, display: 'flex' }}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

            {/* ══ INTERACTIVE LAUNDRY RATE MENU (WHEN LAUNDRY IS SELECTED) ══ */}
            {selected === 'LAUNDRY' && (
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.9)',
                  border: '1px solid rgba(34, 211, 238, 0.3)',
                  borderRadius: '20px',
                  padding: '20px',
                  marginBottom: '24px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <div>
                    <h3 style={{ color: 'white', fontSize: '16px', fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Shirt size={18} color="#22d3ee" /> Laundry Service Menu & Rates
                    </h3>
                    <p style={{ color: '#94a3b8', fontSize: '12px', margin: '4px 0 0 0' }}>
                      Choose the garments or items you want washed, dry cleaned, or ironed.
                    </p>
                  </div>

                  {totalLaundryItems > 0 && (
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 800 }}>Total Estimate</span>
                      <div style={{ fontSize: '18px', fontWeight: 900, color: '#34d399' }}>
                        ₹{totalLaundryCost} <span style={{ fontSize: '12px', color: '#94a3b8' }}>({totalLaundryItems} items)</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Category Pills */}
                <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '14px' }}>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '10px',
                        border: selectedCategory === cat ? '1px solid #22d3ee' : '1px solid rgba(255,255,255,0.1)',
                        background: selectedCategory === cat ? 'rgba(34,211,238,0.15)' : 'rgba(255,255,255,0.03)',
                        color: selectedCategory === cat ? '#22d3ee' : '#94a3b8',
                        fontSize: '11px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Items List */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[360px] overflow-y-auto">
                  {laundryMenu
                    .filter((m) => selectedCategory === 'ALL' || m.category === selectedCategory)
                    .map((item) => {
                      const qty = laundrySelections[item.id] || 0;
                      return (
                        <div
                          key={item.id}
                          style={{
                            background: qty > 0 ? 'rgba(34, 211, 238, 0.08)' : 'rgba(255, 255, 255, 0.02)',
                            border: qty > 0 ? '1px solid rgba(34, 211, 238, 0.4)' : '1px solid rgba(255, 255, 255, 0.06)',
                            borderRadius: '14px',
                            padding: '12px 14px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <div>
                            <div style={{ color: 'white', fontWeight: 800, fontSize: '13px' }}>{item.name}</div>
                            <div style={{ color: '#94a3b8', fontSize: '11px', marginTop: '2px' }}>
                              {item.serviceType} • <span style={{ color: '#38bdf8' }}>{item.turnaround}</span>
                            </div>
                            <div style={{ color: '#34d399', fontWeight: 900, fontSize: '14px', marginTop: '4px' }}>
                              ₹{item.price}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button
                              onClick={() => handleUpdateQty(item.id, -1)}
                              disabled={qty === 0}
                              style={{
                                width: '28px',
                                height: '28px',
                                borderRadius: '8px',
                                border: '1px solid rgba(255,255,255,0.1)',
                                background: 'rgba(255,255,255,0.05)',
                                color: qty === 0 ? '#475569' : 'white',
                                cursor: qty === 0 ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Minus size={12} />
                            </button>
                            <span style={{ minWidth: '18px', textAlign: 'center', fontWeight: 900, color: 'white', fontSize: '13px' }}>
                              {qty}
                            </span>
                            <button
                              onClick={() => handleUpdateQty(item.id, 1)}
                              style={{
                                width: '28px',
                                height: '28px',
                                borderRadius: '8px',
                                border: '1px solid rgba(34,211,238,0.4)',
                                background: 'rgba(34,211,238,0.2)',
                                color: '#22d3ee',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Priority */}
            <div style={{ marginBottom: '20px' }}>
              <p
                style={{
                  color: 'rgb(100,116,139)',
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '2px',
                  marginBottom: '10px',
                }}
              >
                Priority
              </p>
              <div style={{ display: 'flex', gap: '12px' }}>
                {(['NORMAL', 'URGENT'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPriority(p)}
                    style={{
                      padding: '10px 24px',
                      borderRadius: '12px',
                      border:
                        priority === p
                          ? `2px solid ${p === 'URGENT' ? 'rgba(239,68,68,0.7)' : 'rgba(34,211,238,0.7)'}`
                          : '1px solid rgba(255,255,255,0.1)',
                      background:
                        priority === p
                          ? p === 'URGENT'
                            ? 'rgba(239,68,68,0.15)'
                            : 'rgba(34,211,238,0.15)'
                          : 'rgba(15,23,42,0.6)',
                      color: priority === p ? (p === 'URGENT' ? 'rgb(252,165,165)' : 'rgb(103,232,249)') : 'rgb(100,116,139)',
                      fontSize: '13px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {p === 'URGENT' ? '🚨 Urgent' : '✅ Normal'}
                  </button>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div style={{ marginBottom: '28px' }}>
              <p
                style={{
                  color: 'rgb(100,116,139)',
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '2px',
                  marginBottom: '10px',
                }}
              >
                Additional Instructions / Notes
              </p>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  selected === 'LAUNDRY'
                    ? 'e.g. Please do not bleach the silk shirt, deliver before 7 PM...'
                    : 'Any specific instructions for the team...'
                }
                rows={3}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  borderRadius: '14px',
                  border: '1px solid rgba(99,102,241,0.2)',
                  background: 'rgba(15,23,42,0.7)',
                  color: 'white',
                  fontSize: '15px',
                  resize: 'none',
                  outline: 'none',
                  fontFamily: 'inherit',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {/* Optional contact phone */}
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', color: 'rgb(148,163,184)', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>
                📱 Contact Phone (Optional)
              </label>
              <input
                type="tel"
                value={contactMobile}
                onChange={(e) => setContactMobile(e.target.value)}
                placeholder="Enter mobile number if you want staff to call before arriving"
                maxLength={15}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(99,102,241,0.25)',
                  background: 'rgba(15,23,42,0.7)',
                  color: 'white',
                  fontSize: '14px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <button
              onClick={handleSubmit}
              disabled={loading || (!selected && totalHkSelectedCount === 0)}
              style={{
                width: '100%',
                padding: '18px',
                borderRadius: '16px',
                border: 'none',
                background: !selected && totalHkSelectedCount === 0 ? 'rgba(99,102,241,0.3)' : 'linear-gradient(135deg, #22d3ee, #3b82f6)',
                color: 'white',
                fontSize: '16px',
                fontWeight: 800,
                cursor: !selected && totalHkSelectedCount === 0 ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                boxShadow: selected || totalHkSelectedCount > 0 ? '0 8px 32px rgba(34,211,238,0.3)' : 'none',
              }}
            >
              {loading ? (
                <>
                  <Loader2 size={20} className="animate-spin" /> Submitting...
                </>
              ) : (
                <>
                  <Send size={20} />{' '}
                  {selected === 'LAUNDRY' && totalLaundryCost > 0
                    ? `Order Laundry Pickup (₹${totalLaundryCost})`
                    : totalHkSelectedCount > 0 && !selected
                    ? `Request Selected Items (${totalHkSelectedCount})`
                    : 'Submit Request'}
                </>
              )}
            </button>
          </div>
        )}
      </DashboardSubpage>
    </>
  );
}
