'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CheckCircle2, Circle, ChevronRight, ChevronLeft, Building2, Bed,
  Users, Wifi, Mail, Handshake, Sparkles, Plus, Save, BookOpen,
  ArrowRight, Clock, Shield, Printer, UtensilsCrossed, QrCode,
  Loader2, AlertCircle, ExternalLink, RefreshCw, Star, Globe, X, Pencil, Trash2,
  LayoutGrid, Package, Building, Search, ReceiptText, MessageSquare
} from 'lucide-react';
import { MessageCreditsPanel } from '@/components/hotel/MessageCreditsPanel';
import CategoryAddModal from '@/components/hotel/CategoryAddModal';
import RoomAddModal from '@/components/hotel/RoomAddModal';
import { EmailBookingConfigModal } from '@/components/hotel/EmailBookingConfigModal';
import { StaffMemberForm } from '@/components/forms/staff-member-form';
import { FloorForm } from '@/components/forms/floor-form';
import { TableForm } from '@/components/forms/table-form';
import { CategoryForm } from '@/components/forms/category-form';
import { RestaurantProductForm } from '@/components/forms/restaurant-product-form';
import { productsApi } from '@/lib/api/products';
import { validateGstin } from '@/lib/hotel/gst-validation';

interface StepDef {
  id: number;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const STEPS: StepDef[] = [
  { id: 1, title: 'Property & Timings', subtitle: 'Hotel name, address, contact & check-in/out times', icon: Building2 },
  { id: 2, title: 'Room Categories & Rooms', subtitle: 'Create room types (rates) & bulk add rooms by floor', icon: Bed },
  { id: 3, title: 'Staff & Team', subtitle: 'Add receptionists, housekeepers, chefs & managers', icon: Users },
  { id: 4, title: 'Dining Floors & Tables', subtitle: 'Create restaurant/cafe areas & dining tables', icon: LayoutGrid },
  { id: 5, title: 'Restaurant & Menu Items', subtitle: 'Add menu categories & food/room-service items', icon: UtensilsCrossed },
  { id: 6, title: 'Inventory & Vendors', subtitle: 'Add store/kitchen stock items & suppliers', icon: Package },
  { id: 7, title: 'WiFi, Portal & Rules', subtitle: 'Guest WiFi, timings, room billing & Google Review', icon: Wifi },
  { id: 8, title: 'OTA & Gmail Sync', subtitle: 'Connect multiple Gmails for Booking.com, MMT, Agoda', icon: Mail },
  { id: 9, title: 'Travel Agents', subtitle: 'Add B2B travel agents & commission rates', icon: Handshake },
  { id: 10, title: 'Bill & Receipt Control', subtitle: 'Hide bills from Email, WhatsApp & all portals', icon: ReceiptText },
  { id: 11, title: 'Messages & Credits', subtitle: 'Free message limit, paid balance & UPI recharge', icon: MessageSquare },
  { id: 12, title: 'Review & Launch', subtitle: 'Check readiness, printers/QR links & User Guide', icon: Sparkles },
];

const inputClass =
  'w-full px-3.5 py-2.5 rounded-xl bg-[#080d19] border border-slate-700/80 text-white text-sm font-medium placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all';
const labelClass = 'block text-xs font-bold text-slate-300 mb-1.5';

export default function HotelSetupWizardPage() {
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  // Property & Settings state (reusing /api/setup/properties/current & /api/setup/properties/[id])
  const [propertyId, setPropertyId] = useState('');
  const [propertyCode, setPropertyCode] = useState('');
  const [properties, setProperties] = useState<any[]>([]);
  const [propertyName, setPropertyName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [country, setCountry] = useState('India');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [starRating, setStarRating] = useState('3');
  const [category, setCategory] = useState('MIDSCALE');
  const [checkInTime, setCheckInTime] = useState('14:00');
  const [checkOutTime, setCheckOutTime] = useState('11:00');

  // GST & Tax Details (stored in Property.taxDetails JSON) & UPI
  const [gstin, setGstin] = useState('');
  const [legalName, setLegalName] = useState('');
  const [specifiedPremises, setSpecifiedPremises] = useState(false);
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');

  // WiFi, Portal & Rules state
  const [hotelWifiName, setHotelWifiName] = useState('');
  const [hotelWifiPassword, setHotelWifiPassword] = useState('');
  const [breakfastTimings, setBreakfastTimings] = useState('');
  const [poolTimings, setPoolTimings] = useState('');
  const [gymTimings, setGymTimings] = useState('');
  const [checkoutPolicy, setCheckoutPolicy] = useState('');
  const [guestPortalEnabled, setGuestPortalEnabled] = useState(true);
  const [guestPortalPasswordMode, setGuestPortalPasswordMode] = useState('PHONE');
  const [guestPortalDefaultPassword, setGuestPortalDefaultPassword] = useState('');
  const [restaurantRoomChargingEnabled, setRestaurantRoomChargingEnabled] = useState(false);
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [googlePlaceId, setGooglePlaceId] = useState('');
  const [frontDeskPhone, setFrontDeskPhone] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [portalWelcomeTitle, setPortalWelcomeTitle] = useState('');
  const [portalWelcomeSubtitle, setPortalWelcomeSubtitle] = useState('');
  const [sendOrderReceiptEnabled, setSendOrderReceiptEnabled] = useState(true);
  const [billControlConfig, setBillControlConfig] = useState({
    emailBills: true,
    whatsappBills: true,
    roomPortalBill: true,
    guestPortalBill: true,
    agentPortalBill: true,
    publicBillLinks: true,
  });
  const hideBillsEverywhere =
    !billControlConfig.emailBills &&
    !billControlConfig.whatsappBills &&
    !billControlConfig.roomPortalBill &&
    !billControlConfig.guestPortalBill &&
    !billControlConfig.agentPortalBill &&
    !billControlConfig.publicBillLinks;
  const activeBillChannelsCount = Object.values(billControlConfig).filter(Boolean).length;

  // Room Service & Guest Portal Ordering Timings
  const [orderTimingsEnabled, setOrderTimingsEnabled] = useState(false);
  const [orderOpenTime, setOrderOpenTime] = useState('07:00');
  const [orderCloseTime, setOrderCloseTime] = useState('23:00');
  const [orderClosedMessage, setOrderClosedMessage] = useState('');

  // Gmail / OTA Sync (supports multiple Gmail accounts)
  const [bookingEmail, setBookingEmail] = useState('');
  const [hasGmailPassword, setHasGmailPassword] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [gmailAccounts, setGmailAccounts] = useState<{ email: string; appPassword?: string; hasPassword?: boolean }[]>([]);
  const [newGmailEmail, setNewGmailEmail] = useState('');
  const [newGmailPass, setNewGmailPass] = useState('');
  const [gmailSaving, setGmailSaving] = useState(false);
  const [syncingEmails, setSyncingEmails] = useState(false);

  // Rooms & Categories (reusing CategoryAddModal & RoomAddModal)
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [showRoomModal, setShowRoomModal] = useState(false);
  const [editingRoom, setEditingRoom] = useState<any | null>(null);

  // Bulk Room Generator state
  const [showBulkRooms, setShowBulkRooms] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [bulkFloor, setBulkFloor] = useState('1');
  const [bulkStartNo, setBulkStartNo] = useState('101');
  const [bulkCount, setBulkCount] = useState('10');
  const [bulkSkipInput, setBulkSkipInput] = useState('');
  const [bulkToggledSkips, setBulkToggledSkips] = useState<string[]>([]);
  const [bulkCreating, setBulkCreating] = useState(false);
  const [bulkProgress, setBulkProgress] = useState('');

  // Staff (reusing StaffMemberForm)
  const [staffList, setStaffList] = useState<any[]>([]);
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffError, setStaffError] = useState('');

  // Travel Agents (reusing /api/hotel/agents)
  const [agents, setAgents] = useState<any[]>([]);
  const [showAgentForm, setShowAgentForm] = useState(false);
  const [agentSaving, setAgentSaving] = useState(false);
  const [agentForm, setAgentForm] = useState({
    name: '',
    phone: '',
    email: '',
    companyName: '',
    city: '',
    commissionRate: '10',
    pinCode: '1234',
    allowedDaysAhead: '30',
  });

  // Step 4: Dining Floors & Tables
  const [floors, setFloors] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [showFloorForm, setShowFloorForm] = useState(false);
  const [showTableForm, setShowTableForm] = useState(false);
  const [floorTableSaving, setFloorTableSaving] = useState(false);

  // Step 5: Restaurant Menu Categories & Products
  const [menuCategories, setMenuCategories] = useState<any[]>([]);
  const [menuProducts, setMenuProducts] = useState<any[]>([]);
  const [showMenuCatForm, setShowMenuCatForm] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [menuSaving, setMenuSaving] = useState(false);
  const [seedingMenu, setSeedingMenu] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkDeletingProducts, setBulkDeletingProducts] = useState(false);

  // Step 6: Inventory & Vendors
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [showInvForm, setShowInvForm] = useState(false);
  const [showVendorForm, setShowVendorForm] = useState(false);
  const [invSaving, setInvSaving] = useState(false);
  const [seedingInv, setSeedingInv] = useState(false);
  const [deletingInv, setDeletingInv] = useState(false);
  const [invSearch, setInvSearch] = useState('');
  const [invCatFilter, setInvCatFilter] = useState('ALL');
  const [selectedInvIds, setSelectedInvIds] = useState<string[]>([]);
  const [vendorSaving, setVendorSaving] = useState(false);
  const [invForm, setInvForm] = useState({
    name: '',
    category: 'Kitchen',
    unit: 'Kg',
    currentStock: '10',
    reorderLevel: '5',
    unitCost: '0',
  });
  const [vendorForm, setVendorForm] = useState({
    name: '',
    phone: '',
    email: '',
    category: 'Grocery & Kitchen',
    address: '',
    gstNumber: '',
  });

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
  };

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [propRes, allPropsRes, typesRes, roomsRes, staffRes, agentsRes, portalRes, emailCfgRes, floorsRes, tablesRes, menuCatRes, productsRes, invRes, vendorRes, orderTimingsRes] = await Promise.all([
        fetch('/api/setup/properties/current').then(r => r.json()).catch(() => ({})),
        fetch('/api/setup/properties').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/room-types').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/rooms').then(r => r.json()).catch(() => ({})),
        fetch('/api/staff-members').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/agents').then(r => r.json()).catch(() => ({})),
        fetch('/api/room-portal/config?adminMode=true').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/email-bookings').then(r => r.json()).catch(() => ({})),
        fetch('/api/floors').then(r => r.json()).catch(() => ({})),
        fetch('/api/tables').then(r => r.json()).catch(() => ({})),
        fetch('/api/categories').then(r => r.json()).catch(() => ({})),
        fetch('/api/products').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/inventory-summary').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/vendor').then(r => r.json()).catch(() => ({})),
        fetch('/api/hotel/order-timings').then(r => r.json()).catch(() => ({})),
      ]);

      if (allPropsRes?.success && Array.isArray(allPropsRes.data)) {
        setProperties(allPropsRes.data);
      }

      if (propRes?.success && propRes.data) {
        const p = propRes.data;
        setPropertyId(p.id || '');
        setPropertyCode(p.code || '');
        setPropertyName(p.name || '');
        setBrandName(p.brandName || '');
        setAddress(p.address || '');
        setCity(p.city || '');
        setStateName(p.state || '');
        setCountry(p.country || 'India');
        setPhone(p.phone || '');
        setEmail(p.bookingEmail || p.email || '');
        setBookingEmail(p.bookingEmail || p.email || '');
        setHasGmailPassword(Boolean(p.gmailAppPassword));
        setWebsite(p.website || '');
        setStarRating(String(p.starRating || '3'));
        setCategory(p.hotelCategory || 'MIDSCALE');
        setCheckInTime(p.checkInTime || '14:00');
        setCheckOutTime(p.checkOutTime || '11:00');
        setUpiId(p.upiId || '');
        setUpiName(p.upiName || '');

        const rawTd = String(p.taxDetails || '').trim();
        if (rawTd.startsWith('{')) {
          try {
            const parsedTd = JSON.parse(rawTd);
            setGstin(parsedTd.gstin || '');
            setLegalName(parsedTd.legalName || '');
            setSpecifiedPremises(Boolean(parsedTd.specifiedPremises));
          } catch {}
        } else if (rawTd && !rawTd.toLowerCase().includes('not registered')) {
          setGstin(rawTd);
        }

        setHotelWifiName(p.hotelWifiName || '');
        setHotelWifiPassword(p.hotelWifiPassword || '');
        setBreakfastTimings(p.breakfastTimings || '');
        setPoolTimings(p.poolTimings || '');
        setGymTimings(p.gymTimings || '');
        setCheckoutPolicy(p.checkoutPolicy || '');
        setGuestPortalEnabled(p.guestPortalEnabled !== false);
        setGuestPortalPasswordMode(p.guestPortalPasswordMode || 'PHONE');
        setGuestPortalDefaultPassword(p.guestPortalDefaultPassword || '');
        setRestaurantRoomChargingEnabled(p.restaurantRoomChargingEnabled === true);

        fetch(`/api/hotel/receipt-settings?propertyId=${encodeURIComponent(p.id)}`)
          .then(r => r.json())
          .then(d => {
            if (d?.success && d.data && typeof d.data.enabled === 'boolean') {
              setSendOrderReceiptEnabled(d.data.enabled);
            }
          })
          .catch(() => {});

        fetch(`/api/hotel/bill-visibility?propertyId=${encodeURIComponent(p.id)}`)
          .then(r => r.json())
          .then(d => {
            if (d?.success && d.data?.config) {
              setBillControlConfig({
                emailBills: d.data.config.emailBills !== false,
                whatsappBills: d.data.config.whatsappBills !== false,
                roomPortalBill: d.data.config.roomPortalBill !== false,
                guestPortalBill: d.data.config.guestPortalBill !== false,
                agentPortalBill: d.data.config.agentPortalBill !== false,
                publicBillLinks: d.data.config.publicBillLinks !== false,
              });
            }
          })
          .catch(() => {});
      }

      if (portalRes?.success && portalRes.data) {
        if (portalRes.data.googleReviewUrl) setGoogleReviewUrl(portalRes.data.googleReviewUrl);
        if (portalRes.data.googlePlaceId) setGooglePlaceId(portalRes.data.googlePlaceId);
        if (portalRes.data.frontDeskPhone) setFrontDeskPhone(portalRes.data.frontDeskPhone);
        if (portalRes.data.emergencyPhone) setEmergencyPhone(portalRes.data.emergencyPhone);
        if (portalRes.data.welcomeTitle) setPortalWelcomeTitle(portalRes.data.welcomeTitle);
        if (portalRes.data.welcomeSubtitle) setPortalWelcomeSubtitle(portalRes.data.welcomeSubtitle);
      } else if (propRes?.success && propRes.data?.phone) {
        setFrontDeskPhone(propRes.data.phone);
      }

      if (typesRes?.success && Array.isArray(typesRes.data)) {
        setRoomTypes(typesRes.data);
        if (typesRes.data.length > 0 && !bulkCategoryId) {
          setBulkCategoryId(typesRes.data[0].id);
        }
      }
      if (roomsRes?.success && Array.isArray(roomsRes.data)) setRooms(roomsRes.data);
      if (staffRes?.success && Array.isArray(staffRes.data)) setStaffList(staffRes.data);
      if (agentsRes?.success && Array.isArray(agentsRes.data)) setAgents(agentsRes.data);
      if (emailCfgRes?.propertyConfig?.gmailAccounts) {
        setGmailAccounts(emailCfgRes.propertyConfig.gmailAccounts);
        setHasGmailPassword(emailCfgRes.propertyConfig.gmailAccounts.length > 0);
      }
      if (floorsRes?.success && Array.isArray(floorsRes.data)) setFloors(floorsRes.data);
      if (tablesRes?.success && Array.isArray(tablesRes.data)) setTables(tablesRes.data);
      if (menuCatRes?.success && Array.isArray(menuCatRes.data)) setMenuCategories(menuCatRes.data);
      if (productsRes?.success && Array.isArray(productsRes.data)) setMenuProducts(productsRes.data);
      if (invRes?.success && Array.isArray(invRes.data?.items)) setInventoryItems(invRes.data.items);
      else if (invRes?.success && Array.isArray(invRes.data)) setInventoryItems(invRes.data);
      if (vendorRes?.success && Array.isArray(vendorRes.data)) setVendors(vendorRes.data);
      if (orderTimingsRes?.success && orderTimingsRes.data) {
        setOrderTimingsEnabled(Boolean(orderTimingsRes.data.enabled));
        setOrderOpenTime(orderTimingsRes.data.openTime || '07:00');
        setOrderCloseTime(orderTimingsRes.data.closeTime || '23:00');
        setOrderClosedMessage(orderTimingsRes.data.closedMessage || '');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Save Step 1 or Step 4 using existing PUT /api/setup/properties/[id]
  const savePropertySettings = async (goNext = false) => {
    if (!propertyId) {
      notify('Property ID not found. Please refresh.', 'err');
      return;
    }
    // E2E-11: the step said phone and address were required but saved without them
    const missing = [
      !propertyName.trim() && 'hotel name',
      !address.trim() && 'address',
      !city.trim() && 'city',
      !/^[+0-9\s-]{10,15}$/.test(phone.trim()) && 'a 10-digit phone number',
    ].filter(Boolean);
    if (missing.length) {
      notify(`Please enter ${missing.join(', ')} before saving.`, 'err');
      return;
    }
    if (gstin.trim()) {
      const check = validateGstin(gstin);
      if (!check.valid) {
        notify(check.error || 'Invalid GSTIN format', 'err');
        return;
      }
    }
    setSaving(true);
    try {
      const activeEmail = (bookingEmail || email || '').trim();
      const taxDetailsPayload =
        gstin.trim() || legalName.trim() || specifiedPremises
          ? JSON.stringify({
              gstin: gstin.trim().toUpperCase(),
              legalName: legalName.trim(),
              specifiedPremises,
            })
          : null;

      const res = await fetch(`/api/setup/properties/${propertyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: propertyName,
          brandName,
          address,
          city,
          state: stateName,
          country,
          phone,
          email: activeEmail,
          bookingEmail: activeEmail,
          website,
          starRating: Number(starRating),
          hotelCategory: category,
          checkInTime,
          checkOutTime,
          taxDetails: taxDetailsPayload,
          upiId: upiId.trim() || null,
          upiName: upiName.trim() || null,
          guestPortalEnabled,
          hotelWifiName,
          hotelWifiPassword,
          breakfastTimings,
          poolTimings,
          gymTimings,
          checkoutPolicy,
          restaurantRoomChargingEnabled,
        }),
      });

      await fetch('/api/room-portal/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId,
          googleReviewUrl,
          googlePlaceId,
          frontDeskPhone: frontDeskPhone.trim(),
          emergencyPhone: emergencyPhone.trim(),
          welcomeTitle: portalWelcomeTitle.trim(),
          welcomeSubtitle: portalWelcomeSubtitle.trim(),
          wifiName: hotelWifiName,
          wifiPassword: hotelWifiPassword,
        }),
      }).catch(() => {});

      await fetch('/api/hotel/receipt-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId,
          enabled: sendOrderReceiptEnabled,
        }),
      }).catch(() => {});

      await fetch('/api/hotel/bill-visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId,
          config: billControlConfig,
        }),
      }).catch(() => {});

      await fetch('/api/hotel/order-timings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId,
          enabled: orderTimingsEnabled,
          openTime: orderOpenTime,
          closeTime: orderCloseTime,
          closedMessage: orderClosedMessage,
        }),
      }).catch(() => {});

      const data = await res.json();
      if (data.success) {
        notify('Saved successfully!');
        if (goNext) goToStep(Math.min(12, currentStep + 1));
      } else {
        notify(data.message || 'Failed to save settings', 'err');
      }
    } catch {
      notify('Network error while saving', 'err');
    } finally {
      setSaving(false);
    }
  };

  // Existing CategoryAddModal handler (create or edit)
  const handleSaveCategory = async (payload: any) => {
    const isEdit = Boolean(payload?.id);
    const res = await fetch('/api/hotel/room-types', {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.success) {
      setShowCategoryModal(false);
      setEditingCategory(null);
      notify(isEdit ? 'Room Category updated!' : 'Room Category added!');
      const updated = await fetch('/api/hotel/room-types').then(r => r.json());
      if (updated?.success) {
        setRoomTypes(updated.data || []);
        if (data.data?.id && !isEdit) setBulkCategoryId(data.data.id);
      }
    } else {
      notify(data.error || data.message || 'Failed to save category', 'err');
    }
  };

  // Existing RoomAddModal handler (create or edit)
  const handleSaveRoom = async (payload: any) => {
    const isEdit = Boolean(payload?.id);
    const res = await fetch('/api/hotel/rooms', {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.success) {
      setShowRoomModal(false);
      setEditingRoom(null);
      notify(isEdit ? 'Room updated!' : 'Room added!');
      const updated = await fetch('/api/hotel/rooms').then(r => r.json());
      if (updated?.success) setRooms(updated.data || []);
    } else {
      notify(data.error || data.message || 'Failed to save room', 'err');
    }
  };

  // Delete an existing room
  const handleDeleteRoom = async (room: any) => {
    if (!confirm(`Delete Room ${room.roomNumber}?`)) return;
    try {
      const res = await fetch(`/api/hotel/rooms?id=${room.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        notify(`Room ${room.roomNumber} deleted.`);
        setRooms(prev => prev.filter(r => r.id !== room.id));
      } else {
        notify(data.error || data.message || 'Failed to delete room', 'err');
      }
    } catch {
      notify('Error deleting room', 'err');
    }
  };

  // Multi-Gmail Account Save & Sync handlers
  const saveGmailAccountsList = async (updatedList: { email: string; appPassword?: string; hasPassword?: boolean }[]) => {
    setGmailSaving(true);
    try {
      const res = await fetch('/api/hotel/email-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SAVE_EMAIL_CONFIG',
          propertyId,
          gmailAccounts: updatedList.map(a => ({
            email: a.email,
            ...(a.appPassword ? { appPassword: a.appPassword } : {}),
          })),
        }),
      }).then(r => r.json());

      if (res.success) {
        setGmailAccounts(updatedList.map(a => ({ email: a.email, hasPassword: true })));
        setHasGmailPassword(updatedList.length > 0);
        setBookingEmail(updatedList.map(a => a.email).join(', '));
        notify(updatedList.length > 0 ? `${updatedList.length} Gmail account(s) saved!` : 'Gmail account removed.');
        return true;
      } else {
        notify(res.message || res.error || 'Failed to save Gmail accounts', 'err');
        return false;
      }
    } catch {
      notify('Network error saving Gmail accounts', 'err');
      return false;
    } finally {
      setGmailSaving(false);
    }
  };

  const handleAddGmailAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = newGmailEmail.trim();
    const pw = newGmailPass.replace(/\s+/g, '');
    if (!em || !pw) {
      notify('Please enter both Gmail address and 16-digit App Password.', 'err');
      return;
    }
    const filtered = gmailAccounts.filter(a => a.email.toLowerCase() !== em.toLowerCase());
    const nextList = [...filtered, { email: em, appPassword: pw, hasPassword: true }];
    const ok = await saveGmailAccountsList(nextList);
    if (ok) {
      setNewGmailEmail('');
      setNewGmailPass('');
    }
  };

  const handleRemoveGmailAccount = async (emailToRemove: string) => {
    const nextList = gmailAccounts.filter(a => a.email !== emailToRemove);
    await saveGmailAccountsList(nextList);
  };

  const handleSyncAllEmailsNow = async () => {
    if (!propertyId) return;
    setSyncingEmails(true);
    try {
      const res = await fetch('/api/hotel/email-bookings/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ propertyId }),
      }).then(r => r.json());
      if (res.success) {
        notify(`Sync complete! ${res.data?.synced ?? 0} new booking(s) imported.`);
      } else {
        notify(res.message || res.error || 'Sync failed', 'err');
      }
    } catch {
      notify('Failed to sync emails', 'err');
    } finally {
      setSyncingEmails(false);
    }
  };

  // Step 5 Menu Seed & Delete Handlers
  const refreshMenuData = async () => {
    const [catRes, prodRes] = await Promise.all([
      fetch('/api/categories').then(r => r.json()).catch(() => ({})),
      fetch('/api/products').then(r => r.json()).catch(() => ({})),
    ]);
    if (catRes?.success && Array.isArray(catRes.data)) setMenuCategories(catRes.data);
    if (prodRes?.success && Array.isArray(prodRes.data)) setMenuProducts(prodRes.data);
  };

  const handleSeedStarterMenu = async (menuType: 'RESTAURANT' | 'CAFE' | 'BAR' | 'ALL') => {
    setSeedingMenu(true);
    try {
      const res = await fetch('/api/products/seed-menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ propertyId, menuType }),
      }).then(r => r.json());
      if (res.success) {
        await refreshMenuData();
        notify(res.message || `${menuType} menu loaded!`);
      } else {
        notify(res.message || res.error || 'Failed to load starter menu', 'err');
      }
    } catch {
      notify('Error loading starter menu', 'err');
    } finally {
      setSeedingMenu(false);
    }
  };

  const handleDeleteSingleProduct = async (product: any) => {
    try {
      await productsApi.delete(product.id);
      setMenuProducts(prev => prev.filter(p => p.id !== product.id));
      setSelectedProductIds(prev => prev.filter(id => id !== product.id));
      notify(`Removed "${product.name}"`);
    } catch (err: any) {
      notify(err?.message || 'Failed to delete product', 'err');
    }
  };

  const handleBulkDeleteProducts = async (idsToDelete: string[]) => {
    if (idsToDelete.length === 0) return;
    if (!confirm(`Delete ${idsToDelete.length} selected menu product(s)?`)) return;
    setBulkDeletingProducts(true);
    let deleted = 0;
    try {
      for (let i = 0; i < idsToDelete.length; i += 10) {
        const chunk = idsToDelete.slice(i, i + 10);
        await Promise.all(
          chunk.map(async id => {
            try {
              await productsApi.delete(id);
              deleted++;
            } catch {}
          })
        );
      }
      const deletedSet = new Set(idsToDelete);
      setMenuProducts(prev => prev.filter(p => !deletedSet.has(p.id)));
      setSelectedProductIds(prev => prev.filter(id => !deletedSet.has(id)));
      notify(`${deleted} product(s) deleted.`);
    } finally {
      setBulkDeletingProducts(false);
    }
  };

  // Step 6 Inventory Seed & Delete Handlers
  const handleSeedHotelInventory = async () => {
    setSeedingInv(true);
    try {
      const res = await fetch('/api/hotel/inventory-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SEED_DEFAULTS', propertyId }),
      }).then(r => r.json());
      if (res.success) {
        const updated = await fetch('/api/hotel/inventory-summary').then(r => r.json());
        if (updated?.success && Array.isArray(updated.data?.items)) setInventoryItems(updated.data.items);
        notify(res.message || 'Hotel inventory loaded!');
      } else {
        notify(res.message || 'Failed to load inventory', 'err');
      }
    } catch {
      notify('Error loading hotel inventory', 'err');
    } finally {
      setSeedingInv(false);
    }
  };

  const handleDeleteInventoryItems = async (ids: string[], skipConfirm = false) => {
    if (ids.length === 0) return;
    if (!skipConfirm && !confirm(`Delete ${ids.length} inventory item(s)?`)) return;
    setDeletingInv(true);
    try {
      const res = await fetch('/api/hotel/inventory-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DELETE_ITEMS', propertyId, itemIds: ids }),
      }).then(r => r.json());
      if (res.success) {
        const removedSet = new Set(ids);
        setInventoryItems(prev => prev.filter(i => !removedSet.has(i.id)));
        setSelectedInvIds(prev => prev.filter(id => !removedSet.has(id)));
        notify(res.message || `${ids.length} item(s) removed.`);
      } else {
        notify(res.message || 'Failed to remove item(s)', 'err');
      }
    } catch {
      notify('Error removing inventory item(s)', 'err');
    } finally {
      setDeletingInv(false);
    }
  };

  // Compute bulk room numbers preview (supports numeric like 101 or prefix+number like A101)
  const existingRoomSet = new Set(rooms.map((r: any) => String(r.roomNumber).trim().toUpperCase()));
  const manualSkipSet = new Set(
    bulkSkipInput
      .split(',')
      .map(s => s.trim().toUpperCase())
      .filter(Boolean)
  );
  const toggledSkipSet = new Set(bulkToggledSkips.map(s => s.toUpperCase()));

  const generatedBulkRooms = (() => {
    const count = Math.min(100, Math.max(0, Number(bulkCount) || 0));
    const rawStart = bulkStartNo.trim() || '101';
    const match = rawStart.match(/^(.*?)(\d+)$/);
    const prefix = match ? match[1] : '';
    const startNum = match ? Number(match[2]) : 101;
    const padLen = match ? match[2].length : 0;

    const list: { roomNumber: string; exists: boolean; skipped: boolean }[] = [];
    for (let i = 0; i < count; i++) {
      const numStr = String(startNum + i).padStart(padLen, '0');
      const roomNumber = `${prefix}${numStr}`;
      const upper = roomNumber.toUpperCase();
      const exists = existingRoomSet.has(upper);
      const skipped = manualSkipSet.has(upper) || toggledSkipSet.has(upper);
      list.push({ roomNumber, exists, skipped });
    }
    return list;
  })();

  const readyBulkRooms = generatedBulkRooms.filter(r => !r.exists && !r.skipped);

  const handleBulkCreateRooms = async () => {
    const targetCategoryId = bulkCategoryId || roomTypes[0]?.id;
    if (!targetCategoryId) {
      notify('Please select or add a Room Category first.', 'err');
      return;
    }
    if (readyBulkRooms.length === 0) {
      notify('No new rooms to create. Check starting number or skipped rooms.', 'err');
      return;
    }

    setBulkCreating(true);
    let created = 0;
    let failed = 0;
    try {
      for (let i = 0; i < readyBulkRooms.length; i++) {
        const rm = readyBulkRooms[i];
        setBulkProgress(`Creating ${i + 1} / ${readyBulkRooms.length} (Room ${rm.roomNumber})...`);
        try {
          const res = await fetch('/api/hotel/rooms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              roomNumber: rm.roomNumber,
              roomTypeId: targetCategoryId,
              floor: bulkFloor.trim() || '1',
              gstRate: 0,
            }),
          }).then(r => r.json());
          if (res.success) created++;
          else failed++;
        } catch {
          failed++;
        }
      }

      const updated = await fetch('/api/hotel/rooms').then(r => r.json());
      if (updated?.success) setRooms(updated.data || []);

      if (created > 0) {
        notify(`${created} room(s) created on Floor ${bulkFloor || '1'}!${failed > 0 ? ` (${failed} failed)` : ''}`);
        setShowBulkRooms(false);
        setBulkToggledSkips([]);
        setBulkSkipInput('');
      } else {
        notify('Could not create rooms. Please check room category & permissions.', 'err');
      }
    } finally {
      setBulkCreating(false);
      setBulkProgress('');
    }
  };

  // Existing Agent creation handler
  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgentSaving(true);
    try {
      const res = await fetch('/api/hotel/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...agentForm,
          commissionRate: Number(agentForm.commissionRate || 10),
          allowedDaysAhead: Number(agentForm.allowedDaysAhead || 30),
        }),
      });
      const data = await res.json();
      if (data.success) {
        notify('Travel Agent added!');
        setShowAgentForm(false);
        setAgentForm({
          name: '', phone: '', email: '', companyName: '',
          city: '', commissionRate: '10', pinCode: '1234', allowedDaysAhead: '30',
        });
        const updated = await fetch('/api/hotel/agents').then(r => r.json());
        if (updated?.success) setAgents(updated.data || []);
      } else {
        notify(data.error || data.message || 'Failed to add agent', 'err');
      }
    } catch {
      notify('Failed to add travel agent', 'err');
    } finally {
      setAgentSaving(false);
    }
  };

  const goToStep = (stepNum: number) => {
    setCurrentStep(stepNum);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Completion checks for each step
  const stepDone: Record<number, boolean> = {
    1: Boolean(propertyName.trim() && address.trim()),
    2: roomTypes.length > 0 && rooms.length > 0,
    3: staffList.length > 0,
    4: floors.length > 0 && tables.length > 0,
    5: menuCategories.length > 0 && menuProducts.length > 0,
    6: inventoryItems.length > 0 || vendors.length > 0,
    7: Boolean(hotelWifiName.trim() || breakfastTimings.trim()),
    8: Boolean(gmailAccounts.length > 0 || (bookingEmail.trim() && hasGmailPassword)),
    9: agents.length > 0,
    10: true,
    11: true,
    12: Boolean(propertyName.trim() && roomTypes.length > 0 && rooms.length > 0 && staffList.length > 0),
  };

  const completedCount = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(id => stepDone[id]).length;
  const progressPct = Math.round((completedCount / 11) * 100);

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="animate-spin text-indigo-400" size={32} />
        <p className="text-sm font-semibold">Loading your PMS setup...</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border text-sm font-bold flex items-center gap-2 ${
            toastMsg.type === 'ok'
              ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/95 border-rose-500/40 text-rose-300'
          }`}
        >
          {toastMsg.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          {toastMsg.text}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[11px] font-bold mb-2">
            <Sparkles size={12} /> All-in-One PMS Setup Wizard
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Setup Your Hotel PMS Step-by-Step
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Fill these simple steps one by one — your entire PMS will be ready to use.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <p className="text-xs text-slate-400 font-semibold">Setup Progress</p>
            <p className="text-lg font-black text-emerald-400">{progressPct}% Ready</p>
          </div>
          <Link
            href="/hotel/guide"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition-colors"
          >
            <BookOpen size={15} className="text-amber-400" />
            How to Use Guide
          </Link>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-500"
          style={{ width: `${Math.max(10, progressPct)}%` }}
        />
      </div>

      {/* Main Layout: Left Stepper + Right Active Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Stepper Sidebar */}
        <div className="lg:col-span-4 space-y-2">
          {STEPS.map(step => {
            const active = currentStep === step.id;
            const done = stepDone[step.id];
            const Icon = step.icon;
            return (
              <button
                key={step.id}
                onClick={() => goToStep(step.id)}
                className={`w-full flex items-center gap-3.5 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600/25 to-violet-600/15 border-indigo-500/70 shadow-lg shadow-indigo-500/15'
                    : 'bg-[#0b1120] border-slate-800/90 hover:border-slate-700 hover:bg-[#0f172a]'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-black text-sm transition-colors ${
                    active
                      ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/30'
                      : done
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-800/90 text-slate-400 border border-slate-700/60'
                  }`}
                >
                  {done && !active ? <CheckCircle2 size={18} /> : step.id}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-bold truncate ${active ? 'text-white' : 'text-slate-200'}`}>
                      {step.title}
                    </span>
                    {done && (
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 shrink-0">
                        Done
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{step.subtitle}</p>
                </div>
                <Icon size={16} className={active ? 'text-indigo-400 shrink-0' : 'text-slate-600 shrink-0'} />
              </button>
            );
          })}
        </div>

        {/* Active Step Content */}
        <div className="lg:col-span-8 bg-[#0b1120] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-6 shadow-2xl">
          {/* STEP 1: Property & Timings */}
          {currentStep === 1 && (
            <div className="space-y-5">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 1 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">Property Info & Check-in / Check-out Timings</h2>
                <p className="text-xs text-slate-400 mt-1">
                  This details appear on guest invoices, booking confirmations, and the Guest Portal.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Hotel / Property Name *</label>
                  <input
                    className={inputClass}
                    value={propertyName}
                    onChange={e => setPropertyName(e.target.value)}
                    placeholder="e.g. Grand Himalayan Resort"
                  />
                </div>
                <div>
                  <label className={labelClass}>Brand / Legal Entity Name</label>
                  <input
                    className={inputClass}
                    value={brandName}
                    onChange={e => setBrandName(e.target.value)}
                    placeholder="e.g. Himalayan Hospitality Pvt Ltd"
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone Number *</label>
                  <input
                    className={inputClass}
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div>
                  <label className={labelClass}>Official Email</label>
                  <input
                    type="email"
                    className={inputClass}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="reservations@yourhotel.com"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Full Address *</label>
                  <input
                    className={inputClass}
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    placeholder="Street, Landmark, PIN Code"
                  />
                </div>
                <div>
                  <label className={labelClass}>City</label>
                  <input
                    className={inputClass}
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="e.g. Manali / Jaipur"
                  />
                </div>
                <div>
                  <label className={labelClass}>State</label>
                  <input
                    className={inputClass}
                    value={stateName}
                    onChange={e => setStateName(e.target.value)}
                    placeholder="e.g. Himachal Pradesh / Delhi"
                  />
                </div>
                <div>
                  <label className={labelClass}>Website</label>
                  <input
                    className={inputClass}
                    value={website}
                    onChange={e => setWebsite(e.target.value)}
                    placeholder="https://yourhotel.com"
                  />
                </div>
                <div>
                  <label className={labelClass}>Star Rating</label>
                  <select className={inputClass} value={starRating} onChange={e => setStarRating(e.target.value)}>
                    <option value="1">1 Star</option>
                    <option value="2">2 Star</option>
                    <option value="3">3 Star</option>
                    <option value="4">4 Star</option>
                    <option value="5">5 Star</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Hotel Category</label>
                  <select className={inputClass} value={category} onChange={e => setCategory(e.target.value)}>
                    <option value="BUDGET">Budget</option>
                    <option value="MIDSCALE">Midscale</option>
                    <option value="UPSCALE">Upscale</option>
                    <option value="LUXURY">Luxury</option>
                    <option value="BOUTIQUE">Boutique</option>
                    <option value="RESORT">Resort</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Check-in Time</label>
                    <input type="time" className={inputClass} value={checkInTime} onChange={e => setCheckInTime(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelClass}>Check-out Time</label>
                    <input type="time" className={inputClass} value={checkOutTime} onChange={e => setCheckOutTime(e.target.value)} />
                  </div>
                </div>

                {/* Kitchen / Room Ordering Time right next to Check-in/out */}
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-[#080d19] border border-slate-800 space-y-3">
                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-white">Kitchen &amp; Room Food Ordering Time</p>
                      <p className="text-[11px] text-slate-400">
                        Set open/close hours for Room Tablet &amp; Guest Portal food orders
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={orderTimingsEnabled}
                      onChange={e => setOrderTimingsEnabled(e.target.checked)}
                      className="w-4 h-4 accent-amber-500 shrink-0 ml-3"
                    />
                  </label>
                  {orderTimingsEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                      <div>
                        <label className={labelClass}>Kitchen Open Time</label>
                        <input
                          type="time"
                          className={inputClass}
                          value={orderOpenTime}
                          onChange={e => setOrderOpenTime(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Kitchen Close Time</label>
                        <input
                          type="time"
                          className={inputClass}
                          value={orderCloseTime}
                          onChange={e => setOrderCloseTime(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* GST & Tax Registration Section */}
              <div className="p-4 rounded-2xl bg-[#080d19] border border-amber-500/30 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <h3 className="text-xs font-black text-amber-300 uppercase tracking-wider">
                      GST &amp; Tax Registration (For B2B &amp; B2C Tax Invoices)
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Rooms up to ₹7,500/night = 5% GST · Above ₹7,500/night = 18% GST (SAC 996311)
                    </p>
                  </div>
                  {gstin.trim() && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        validateGstin(gstin).valid
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {validateGstin(gstin).valid ? 'Valid GSTIN ✓' : 'Invalid GSTIN'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={labelClass}>Hotel GSTIN Number</label>
                    <input
                      className={`${inputClass} uppercase`}
                      maxLength={15}
                      value={gstin}
                      onChange={e => setGstin(e.target.value.toUpperCase())}
                      placeholder="e.g. 07AAAAA0000A1Z5"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>GST Registered Legal Name</label>
                    <input
                      className={inputClass}
                      value={legalName}
                      onChange={e => setLegalName(e.target.value)}
                      placeholder="e.g. Grand Himalayan Hotels Pvt Ltd"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900/70 border border-slate-800 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">Opted in as Specified Premises (18% F&amp;B GST)</p>
                    <p className="text-[11px] text-slate-400">
                      Tick only if you filed the opt-in declaration (Annexure VII / VIII) for this financial year.
                      The PMS also applies 18% automatically when any room was billed above ₹7,500 per night last financial year.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={specifiedPremises}
                    onChange={e => setSpecifiedPremises(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 shrink-0 ml-3"
                  />
                </label>
              </div>

              {/* Payment & UPI Details Section */}
              <div className="p-4 rounded-2xl bg-[#080d19] border border-slate-800 space-y-3">
                <div>
                  <h3 className="text-xs font-black text-emerald-300 uppercase tracking-wider">
                    Hotel UPI &amp; Payment Details (Optional)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Shown on QR payment screens and guest checkout bills
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={labelClass}>Hotel UPI ID</label>
                    <input
                      className={inputClass}
                      value={upiId}
                      onChange={e => setUpiId(e.target.value)}
                      placeholder="e.g. yourhotel@okicici"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>UPI Receiver / Account Name</label>
                    <input
                      className={inputClass}
                      value={upiName}
                      onChange={e => setUpiName(e.target.value)}
                      placeholder="e.g. Grand Himalayan Resort"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  onClick={() => savePropertySettings(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Only
                </button>
                <button
                  onClick={() => savePropertySettings(true)}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  Save & Next Step <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Room Categories & Rooms (Reusing CategoryAddModal & RoomAddModal) */}
          {currentStep === 2 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 2 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">Room Categories & Individual Rooms</h2>
                <p className="text-xs text-slate-400 mt-1">
                  First create your Room Categories (e.g. Deluxe, Suite) with base rate, then add Rooms (101, 102...).
                </p>
              </div>

              {/* 2A: Room Categories */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white">1. Room Categories ({roomTypes.length})</h3>
                    <p className="text-[11px] text-slate-400">Sets base tariff, occupancy & extra bed charges</p>
                  </div>
                  <button
                    onClick={() => setShowCategoryModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} /> Custom Category
                  </button>
                </div>

                {/* 1-Click Common Category Presets */}
                <div className="p-3 rounded-xl bg-[#080d19] border border-slate-800/90 space-y-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    1-Click Quick Add Common Categories
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { name: 'Standard Room', code: 'STD', baseRate: 2000, maxOccupancy: 2, baseOccupancy: 2, extraAdultRate: 400, extraChildRate: 200 },
                      { name: 'Deluxe Room', code: 'DLX', baseRate: 3500, maxOccupancy: 2, baseOccupancy: 2, extraAdultRate: 500, extraChildRate: 250 },
                      { name: 'Super Deluxe Room', code: 'SDLX', baseRate: 5000, maxOccupancy: 3, baseOccupancy: 2, extraAdultRate: 700, extraChildRate: 350 },
                      { name: 'Executive Room', code: 'EXEC', baseRate: 6500, maxOccupancy: 3, baseOccupancy: 2, extraAdultRate: 800, extraChildRate: 400 },
                      { name: 'Family Suite', code: 'SUITE', baseRate: 8500, maxOccupancy: 4, baseOccupancy: 2, extraAdultRate: 1000, extraChildRate: 500 },
                      { name: 'Dormitory Bed', code: 'DORM', baseRate: 800, maxOccupancy: 1, baseOccupancy: 1, extraAdultRate: 0, extraChildRate: 0 },
                    ].map(preset => {
                      const exists = roomTypes.some(
                        (rt: any) =>
                          String(rt.code).toUpperCase() === preset.code ||
                          String(rt.name).toLowerCase() === preset.name.toLowerCase()
                      );
                      return (
                        <button
                          key={preset.code}
                          type="button"
                          disabled={exists}
                          onClick={() => handleSaveCategory({ ...preset, gstRate: null })}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                            exists
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 cursor-default'
                              : 'bg-slate-900 border-slate-700/80 text-slate-200 hover:border-indigo-500 hover:text-white cursor-pointer'
                          }`}
                        >
                          {exists ? <CheckCircle2 size={12} /> : <Plus size={12} />}
                          {preset.name} (₹{preset.baseRate})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {roomTypes.length === 0 ? (
                  <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                    No room categories yet. Click &quot;Add Category&quot; to create your first one (e.g. Deluxe Room).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {roomTypes.map((rt: any) => (
                      <div key={rt.id} className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">{rt.name}</p>
                          <p className="text-[11px] text-slate-400">
                            Code: {rt.code} · Max {rt.maxOccupancy} guests
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-black text-emerald-400">₹{rt.baseRate}</span>
                          <button
                            type="button"
                            title="Edit Category"
                            onClick={() => {
                              setEditingCategory(rt);
                              setShowCategoryModal(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600/30 text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
                          >
                            <Pencil size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2B: Individual & Bulk Rooms */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-white">2. Rooms ({rooms.length})</h3>
                    <p className="text-[11px] text-slate-400">
                      Add multiple rooms at once by Floor &amp; Category, or add a single room
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowBulkRooms(v => !v)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        showBulkRooms
                          ? 'bg-slate-800 text-slate-200 border border-slate-700'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      }`}
                    >
                      {showBulkRooms ? <X size={14} /> : <Plus size={14} />}
                      {showBulkRooms ? 'Close Bulk Add' : 'Bulk Add Rooms'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (roomTypes.length === 0) {
                          notify('Please add at least one Room Category above first!', 'err');
                          return;
                        }
                        setEditingRoom(null);
                        setShowRoomModal(true);
                      }}
                      title={roomTypes.length === 0 ? 'Add a Room Category first' : 'Add a single room'}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-opacity cursor-pointer ${
                        roomTypes.length === 0 ? 'opacity-50' : ''
                      }`}
                    >
                      <Plus size={14} /> Single Room
                    </button>
                  </div>
                </div>

                {/* Bulk Room Generator Panel */}
                {showBulkRooms && (
                  <div className="p-4 rounded-2xl bg-[#080d19] border border-indigo-500/40 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div>
                        <p className="text-xs font-black text-indigo-300 uppercase tracking-wider">
                          Bulk Room Generator (Add Many Rooms Together)
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Select Category &amp; Floor, enter count, and click any room number below to skip it.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-slate-300">Room Category *</label>
                          <button
                            type="button"
                            onClick={() => setShowCategoryModal(true)}
                            className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                          >
                            + New Category
                          </button>
                        </div>
                        <select
                          className={inputClass}
                          value={bulkCategoryId || roomTypes[0]?.id || ''}
                          onChange={e => setBulkCategoryId(e.target.value)}
                        >
                          {roomTypes.length === 0 && <option value="">No categories — click + New Category</option>}
                          {roomTypes.map((rt: any) => (
                            <option key={rt.id} value={rt.id}>
                              {rt.name} (₹{rt.baseRate})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>Floor *</label>
                        <input
                          className={inputClass}
                          value={bulkFloor}
                          onChange={e => setBulkFloor(e.target.value)}
                          placeholder="e.g. 1, 2, 3, G"
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Starting Room Number *</label>
                        <input
                          className={inputClass}
                          value={bulkStartNo}
                          onChange={e => setBulkStartNo(e.target.value)}
                          placeholder="e.g. 101 or 201 or A101"
                        />
                      </div>

                      <div>
                        <label className={labelClass}>How Many Rooms? *</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          className={inputClass}
                          value={bulkCount}
                          onChange={e => setBulkCount(e.target.value)}
                          placeholder="e.g. 10"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className={labelClass}>Skip Room Numbers (Optional — comma separated)</label>
                        <input
                          className={inputClass}
                          value={bulkSkipInput}
                          onChange={e => setBulkSkipInput(e.target.value)}
                          placeholder="e.g. 103, 113 (or click any room chip below to skip)"
                        />
                      </div>
                    </div>

                    {/* Live Preview of Room Numbers */}
                    {generatedBulkRooms.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-300">
                            Preview ({readyBulkRooms.length} will be created):
                          </span>
                          <span className="text-slate-400">Click a room to skip/include</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                          {generatedBulkRooms.map(item => {
                            if (item.exists) {
                              return (
                                <span
                                  key={item.roomNumber}
                                  title="Already exists in PMS"
                                  className="px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/50 text-[11px] font-semibold text-slate-500 line-through"
                                >
                                  {item.roomNumber} (Exists)
                                </span>
                              );
                            }
                            return (
                              <button
                                key={item.roomNumber}
                                type="button"
                                onClick={() => {
                                  const upper = item.roomNumber.toUpperCase();
                                  setBulkToggledSkips(prev =>
                                    prev.includes(upper) ? prev.filter(x => x !== upper) : [...prev, upper]
                                  );
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                  item.skipped
                                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-400 line-through'
                                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                                }`}
                              >
                                {item.roomNumber}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
                      <span className="text-xs text-slate-400 font-semibold">
                        {bulkProgress || `${readyBulkRooms.length} room(s) ready on Floor ${bulkFloor || '1'}`}
                      </span>
                      <button
                        type="button"
                        onClick={handleBulkCreateRooms}
                        disabled={bulkCreating || readyBulkRooms.length === 0 || roomTypes.length === 0}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black disabled:opacity-40 cursor-pointer"
                      >
                        {bulkCreating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                        {bulkCreating ? 'Creating...' : `Create ${readyBulkRooms.length} Rooms`}
                      </button>
                    </div>
                  </div>
                )}

                {rooms.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-900 border border-slate-800 rounded-xl p-3">
                    {roomTypes.length === 0
                      ? 'Add at least one Room Category above before adding rooms.'
                      : 'No rooms added yet. Click "Bulk Add Rooms" to add multiple rooms at once.'}
                  </p>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(
                      rooms.reduce((acc: Record<string, any[]>, r: any) => {
                        const fl = r.floor ? `Floor ${r.floor}` : 'Floor 1';
                        if (!acc[fl]) acc[fl] = [];
                        acc[fl].push(r);
                        return acc;
                      }, {})
                    ).map(([floorLabel, floorRooms]) => (
                      <div key={floorLabel} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                            {floorLabel} ({floorRooms.length} Rooms)
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                          {floorRooms.map((r: any) => (
                            <div
                              key={r.id}
                              className="p-3 rounded-xl bg-[#080d19] border border-slate-800 hover:border-indigo-500/40 transition-colors flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-black text-white truncate">Room {r.roomNumber}</p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {r.roomType?.name || 'Standard'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  title={`Edit Room ${r.roomNumber}`}
                                  onClick={() => {
                                    setEditingRoom(r);
                                    setShowRoomModal(true);
                                  }}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-indigo-600/30 text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  title={`Delete Room ${r.roomNumber}`}
                                  onClick={() => handleDeleteRoom(r)}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: Staff & Team (Reusing StaffMemberForm) */}
          {currentStep === 3 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 3 of {STEPS.length}</span>
                  <h2 className="text-xl font-black text-white mt-1">Staff & Team Members ({staffList.length})</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Add your Receptionist, Housekeeping, Kitchen/Chef & Bellboy accounts.
                  </p>
                </div>
                <button
                  onClick={() => setShowStaffForm(v => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0"
                >
                  {showStaffForm ? <X size={14} /> : <Plus size={14} />}
                  {showStaffForm ? 'Close Form' : 'Add Staff Member'}
                </button>
              </div>

              {showStaffForm && (
                <div className="bg-[#0d0d1a] rounded-2xl p-5 sm:p-6 border border-white/10 shadow-2xl">
                  <StaffMemberForm
                    properties={properties}
                    onSubmit={async data => {
                      setStaffSaving(true);
                      setStaffError('');
                      try {
                        const res = await fetch('/api/staff-members', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(data),
                        }).then(r => r.json());
                        if (res.success) {
                          notify('Staff member added!');
                          setShowStaffForm(false);
                          const updated = await fetch('/api/staff-members').then(r => r.json());
                          if (updated?.success) setStaffList(updated.data || []);
                        } else {
                          setStaffError(res.error || res.message || 'Failed to add staff');
                        }
                      } catch (err: any) {
                        setStaffError(err.message || 'Error saving staff');
                      } finally {
                        setStaffSaving(false);
                      }
                    }}
                    onCancel={() => setShowStaffForm(false)}
                    loading={staffSaving}
                  />
                  {staffError && (
                    <div className="mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold">
                      {staffError}
                    </div>
                  )}
                </div>
              )}

              {staffList.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                  No staff members added yet. Click &quot;Add Staff Member&quot; above to create login accounts for your team.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {staffList.map((s: any) => (
                    <div key={s.id} className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-white">{s.name}</p>
                        <p className="text-[11px] text-slate-400">{s.designation || 'Staff'} · {s.phone || s.user?.email || 'No contact'}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                        Active
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Dining Floors & Tables (Reusing FloorForm & TableForm) */}
          {currentStep === 4 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 4 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">Dining Floors &amp; Restaurant Tables</h2>
                <p className="text-xs text-slate-400 mt-1">
                  First add your Dining Areas / Floors (e.g. Ground Floor, Rooftop, Cafe), then add Tables (T1, T2, T3...).
                </p>
              </div>

              {/* 4A: Floors / Dining Areas */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white">1. Dining Areas / Floors ({floors.length})</h3>
                    <p className="text-[11px] text-slate-400">Restaurant, Bar, Cafe, or Rooftop seating areas</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFloorForm(v => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {showFloorForm ? <X size={14} /> : <Plus size={14} />}
                    {showFloorForm ? 'Close' : 'Add Floor / Area'}
                  </button>
                </div>

                {showFloorForm && (
                  <div className="p-4 rounded-2xl bg-[#080d19] border border-slate-800">
                    <FloorForm
                      onSubmit={async (data) => {
                        setFloorTableSaving(true);
                        try {
                          const res = await fetch('/api/floors', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ ...data, propertyId }),
                          }).then(r => r.json());
                          if (res.success) {
                            notify('Dining Floor added!');
                            setShowFloorForm(false);
                            const updated = await fetch('/api/floors').then(r => r.json());
                            if (updated?.success) setFloors(updated.data || []);
                          } else {
                            notify(res.message || res.error || 'Failed to add floor', 'err');
                          }
                        } finally {
                          setFloorTableSaving(false);
                        }
                      }}
                      onCancel={() => setShowFloorForm(false)}
                      loading={floorTableSaving}
                    />
                  </div>
                )}

                {floors.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-900 border border-slate-800 rounded-xl p-3">
                    No dining floors added yet. Click &quot;Add Floor / Area&quot; to create your first seating area.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {floors.map((fl: any) => (
                      <div key={fl.id} className="p-3 rounded-xl bg-[#080d19] border border-slate-800">
                        <p className="text-sm font-bold text-white truncate">{fl.name}</p>
                        <p className="text-[10px] text-indigo-400 font-semibold uppercase">{fl.menuType || 'RESTAURANT'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 4B: Tables */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white">2. Dining Tables ({tables.length})</h3>
                    <p className="text-[11px] text-slate-400">Add tables like T1, T2, VIP-1 and assign their seating capacity</p>
                  </div>
                  <button
                    type="button"
                    disabled={floors.length === 0}
                    onClick={() => setShowTableForm(v => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    {showTableForm ? <X size={14} /> : <Plus size={14} />}
                    {showTableForm ? 'Close' : 'Add Table'}
                  </button>
                </div>

                {showTableForm && (
                  <div className="p-4 rounded-2xl bg-[#080d19] border border-slate-800">
                    <TableForm
                      floors={floors}
                      onSubmit={async (data) => {
                        setFloorTableSaving(true);
                        try {
                          const res = await fetch('/api/tables', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ ...data, propertyId }),
                          }).then(r => r.json());
                          if (res.success) {
                            notify('Table added!');
                            setShowTableForm(false);
                            const updated = await fetch('/api/tables').then(r => r.json());
                            if (updated?.success) setTables(updated.data || []);
                          } else {
                            notify(res.message || res.error || 'Failed to add table', 'err');
                          }
                        } finally {
                          setFloorTableSaving(false);
                        }
                      }}
                      onCancel={() => setShowTableForm(false)}
                      loading={floorTableSaving}
                    />
                  </div>
                )}

                {tables.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-900 border border-slate-800 rounded-xl p-3">
                    {floors.length === 0 ? 'Add a Dining Floor above before adding tables.' : 'No tables added yet.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {tables.map((t: any) => (
                      <div key={t.id} className="p-3 rounded-xl bg-[#080d19] border border-slate-800">
                        <p className="text-sm font-black text-white truncate">{t.name}</p>
                        <p className="text-[11px] text-slate-400">{t.capacity || 4} Seats</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 5: Restaurant & Room Service Menu (Reusing CategoryForm & RestaurantProductForm) */}
          {currentStep === 5 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 5 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">Restaurant &amp; Room Service Menu</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Create Menu Categories (Starters, Main Course, Beverages) and add your food/drink items.
                </p>
              </div>

              {/* 1-Click Ready Hotel Menu Bar */}
              <div className="p-4 rounded-2xl bg-[#080d19] border border-indigo-500/35 flex flex-col gap-3">
                <div>
                  <p className="text-xs font-black text-indigo-300 uppercase tracking-wider">
                    1-Click Ready Hotel Menu (Pre-loaded)
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Load standard Indian Breakfast, Starters, Main Course, Beverages &amp; Cafe items in 1 click, then delete anything you don&apos;t need.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={seedingMenu}
                    onClick={() => handleSeedStarterMenu('ALL')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {seedingMenu ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    Load 200+ Items (With HSN &amp; Prices)
                  </button>
                  <button
                    type="button"
                    disabled={seedingMenu}
                    onClick={() => handleSeedStarterMenu('RESTAURANT')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    + Restaurant Only (150+)
                  </button>
                  <button
                    type="button"
                    disabled={seedingMenu}
                    onClick={() => handleSeedStarterMenu('BAR')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-300 text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    + Bar Menu
                  </button>
                </div>
              </div>

              {/* 5A: Menu Categories */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white">1. Menu Categories ({menuCategories.length})</h3>
                    <p className="text-[11px] text-slate-400">Breakfast, Starters, Indian Main Course, Tea/Coffee, etc.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMenuCatForm(v => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {showMenuCatForm ? <X size={14} /> : <Plus size={14} />}
                    {showMenuCatForm ? 'Close' : 'Add Menu Category'}
                  </button>
                </div>

                {showMenuCatForm && (
                  <div className="p-4 rounded-2xl bg-[#080d19] border border-slate-800">
                    <CategoryForm
                      parentCategories={menuCategories}
                      onSubmit={async (data) => {
                        setMenuSaving(true);
                        try {
                          const res = await fetch('/api/categories', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ ...data, propertyId }),
                          }).then(r => r.json());
                          if (res.success) {
                            notify('Menu Category added!');
                            setShowMenuCatForm(false);
                            const updated = await fetch('/api/categories').then(r => r.json());
                            if (updated?.success) setMenuCategories(updated.data || []);
                          } else {
                            notify(res.message || res.error || 'Failed to add category', 'err');
                          }
                        } finally {
                          setMenuSaving(false);
                        }
                      }}
                      onCancel={() => setShowMenuCatForm(false)}
                      loading={menuSaving}
                    />
                  </div>
                )}

                {menuCategories.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {menuCategories.map((c: any) => (
                      <span key={c.id} className="px-3 py-1.5 rounded-xl bg-[#080d19] border border-slate-800 text-xs font-bold text-slate-200">
                        {c.name} <span className="text-[10px] text-slate-500">({c.menuType || 'RESTAURANT'})</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 5B: Menu Products */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white">2. Menu Products ({menuProducts.length})</h3>
                    <p className="text-[11px] text-slate-400">Food &amp; beverage items for POS and Room Service</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/hotel/pos/products"
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                    >
                      Full Menu / AI Scan
                    </Link>
                    <button
                      type="button"
                      disabled={menuCategories.length === 0}
                      onClick={() => setShowProductForm(v => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      {showProductForm ? <X size={14} /> : <Plus size={14} />}
                      {showProductForm ? 'Close' : 'Add Product'}
                    </button>
                  </div>
                </div>

                {showProductForm && (
                  <div className="p-4 rounded-2xl bg-[#080d19] border border-slate-800">
                    <RestaurantProductForm
                      onSubmit={async (data) => {
                        setMenuSaving(true);
                        try {
                          await productsApi.create({ ...data, propertyId });
                          notify('Menu Product added!');
                          setShowProductForm(false);
                          const updated = await fetch('/api/products').then(r => r.json());
                          if (updated?.success) setMenuProducts(updated.data || []);
                        } catch (err: any) {
                          notify(err?.message || 'Failed to add product', 'err');
                        } finally {
                          setMenuSaving(false);
                        }
                      }}
                      onCancel={() => setShowProductForm(false)}
                      loading={menuSaving}
                    />
                  </div>
                )}

                {menuProducts.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-900 border border-slate-800 rounded-xl p-3">
                    {menuCategories.length === 0
                      ? 'Click "Load Restaurant Menu" above or add a Menu Category first.'
                      : 'No menu products added yet. Click "Load Restaurant Menu" or "Add Product".'}
                  </p>
                ) : (() => {
                  const q = menuSearch.trim().toLowerCase();
                  const filteredProducts = q
                    ? menuProducts.filter(
                        (p: any) =>
                          String(p.name || '').toLowerCase().includes(q) ||
                          String(p.category?.name || p.menuType || '').toLowerCase().includes(q)
                      )
                    : menuProducts;
                  const allFilteredSelected =
                    filteredProducts.length > 0 &&
                    filteredProducts.every((p: any) => selectedProductIds.includes(p.id));

                  return (
                    <div className="space-y-3">
                      {/* Search + Bulk Actions Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#080d19] p-2.5 rounded-xl border border-slate-800">
                        <div className="relative flex-1 min-w-[180px]">
                          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                          <input
                            type="text"
                            value={menuSearch}
                            onChange={e => setMenuSearch(e.target.value)}
                            placeholder="Search menu items..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              if (allFilteredSelected) {
                                const fIds = new Set(filteredProducts.map((p: any) => p.id));
                                setSelectedProductIds(prev => prev.filter(id => !fIds.has(id)));
                              } else {
                                const merged = new Set([
                                  ...selectedProductIds,
                                  ...filteredProducts.map((p: any) => p.id),
                                ]);
                                setSelectedProductIds(Array.from(merged));
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                          >
                            {allFilteredSelected ? 'Unselect All' : `Select All (${filteredProducts.length})`}
                          </button>

                          {selectedProductIds.length > 0 && (
                            <button
                              type="button"
                              disabled={bulkDeletingProducts}
                              onClick={() => handleBulkDeleteProducts(selectedProductIds)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 size={12} />
                              {bulkDeletingProducts
                                ? 'Deleting...'
                                : `Delete Selected (${selectedProductIds.length})`}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={bulkDeletingProducts}
                            onClick={() => handleBulkDeleteProducts(menuProducts.map((p: any) => p.id))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Delete All
                          </button>
                        </div>
                      </div>

                      {/* Products Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto pr-1">
                        {filteredProducts.map((p: any) => {
                          const checked = selectedProductIds.includes(p.id);
                          return (
                            <div
                              key={p.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                                checked
                                  ? 'bg-rose-950/20 border-rose-500/40'
                                  : 'bg-[#080d19] border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedProductIds(prev =>
                                      prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]
                                    )
                                  }
                                  className="w-3.5 h-3.5 accent-rose-500 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-white truncate">{p.name}</p>
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {p.category?.name || p.menuType || 'Menu'} · HSN {p.hsnCode || '996331'}
                                    {p.taxRate !== null && p.taxRate !== undefined ? ` · ${p.taxRate}%` : ''}
                                  </p>
                                </div>
                              </label>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs font-black text-emerald-400">₹{p.sellingPrice ?? 0}</span>
                                <button
                                  type="button"
                                  title={`Delete ${p.name}`}
                                  onClick={() => handleDeleteSingleProduct(p)}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* STEP 6: Inventory & Vendors */}
          {currentStep === 6 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 6 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">Hotel Inventory &amp; Vendors</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Add your store/kitchen stock items (e.g. Rice, Cooking Oil, Towels, Soap) and your Suppliers/Vendors.
                </p>
              </div>

              {/* 6A: Inventory Stock Items */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-white">1. Inventory &amp; Store Stock ({inventoryItems.length})</h3>
                    <p className="text-[11px] text-slate-400">
                      Linen, Toiletries, Kitchen/F&amp;B, Housekeeping, Safety, Stationery &amp; Maintenance
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={seedingInv}
                      onClick={handleSeedHotelInventory}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {seedingInv ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                      Load All Hotel Inventory
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInvForm(v => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {showInvForm ? <X size={14} /> : <Plus size={14} />}
                      {showInvForm ? 'Close' : 'Add Custom Item'}
                    </button>
                  </div>
                </div>

                {showInvForm && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setInvSaving(true);
                      try {
                        const res = await fetch('/api/hotel/inventory-summary', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            action: 'ADD_ITEM',
                            propertyId,
                            newItem: {
                              name: invForm.name,
                              category: invForm.category,
                              unit: invForm.unit,
                              currentStock: Number(invForm.currentStock || 0),
                              reorderLevel: Number(invForm.reorderLevel || 0),
                              unitCost: Number(invForm.unitCost || 0),
                            },
                          }),
                        }).then(r => r.json());
                        if (res.success) {
                          notify('Inventory item added!');
                          setShowInvForm(false);
                          setInvForm({ name: '', category: 'Kitchen', unit: 'Kg', currentStock: '10', reorderLevel: '5', unitCost: '0' });
                          const updated = await fetch('/api/hotel/inventory-summary').then(r => r.json());
                          if (updated?.success && Array.isArray(updated.data?.items)) setInventoryItems(updated.data.items);
                        } else {
                          notify(res.message || res.error || 'Failed to add item', 'err');
                        }
                      } finally {
                        setInvSaving(false);
                      }
                    }}
                    className="p-4 rounded-2xl bg-[#080d19] border border-slate-800 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className={labelClass}>Item Name *</label>
                        <input required className={inputClass} value={invForm.name} onChange={e => setInvForm({ ...invForm, name: e.target.value })} placeholder="e.g. Basmati Rice / Bath Soap" />
                      </div>
                      <div>
                        <label className={labelClass}>Category</label>
                        <select className={inputClass} value={invForm.category} onChange={e => setInvForm({ ...invForm, category: e.target.value })}>
                          <option value="F&B">F&amp;B / Kitchen</option>
                          <option value="Linen">Linen &amp; Bedding</option>
                          <option value="Toiletries">Toiletries</option>
                          <option value="Housekeeping">Housekeeping</option>
                          <option value="Safety">Safety</option>
                          <option value="Stationery">Stationery</option>
                          <option value="Maintenance">Maintenance</option>
                          <option value="General">General</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Unit</label>
                        <select className={inputClass} value={invForm.unit} onChange={e => setInvForm({ ...invForm, unit: e.target.value })}>
                          <option value="Kg">Kg</option>
                          <option value="Litre">Litre</option>
                          <option value="Pcs">Pcs</option>
                          <option value="Box">Box</option>
                          <option value="Packet">Packet</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Opening Stock</label>
                        <input type="number" min="0" className={inputClass} value={invForm.currentStock} onChange={e => setInvForm({ ...invForm, currentStock: e.target.value })} />
                      </div>
                      <div>
                        <label className={labelClass}>Low Stock Alert Level</label>
                        <input type="number" min="0" className={inputClass} value={invForm.reorderLevel} onChange={e => setInvForm({ ...invForm, reorderLevel: e.target.value })} />
                      </div>
                      <div>
                        <label className={labelClass}>Unit Cost (₹)</label>
                        <input type="number" min="0" className={inputClass} value={invForm.unitCost} onChange={e => setInvForm({ ...invForm, unitCost: e.target.value })} />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowInvForm(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
                      <button type="submit" disabled={invSaving} className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
                        {invSaving ? 'Saving...' : 'Save Stock Item'}
                      </button>
                    </div>
                  </form>
                )}

                {inventoryItems.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-900 border border-slate-800 rounded-xl p-3">
                    No inventory items yet. Click &quot;Load All Hotel Inventory&quot; above to add all standard hotel stock items in 1 click.
                  </p>
                ) : (() => {
                  const invCats = ['ALL', ...Array.from(new Set(inventoryItems.map((i: any) => i.category || i.sku || 'General')))];
                  const q = invSearch.trim().toLowerCase();
                  const filteredInv = inventoryItems.filter((item: any) => {
                    const cat = item.category || item.sku || 'General';
                    const matchesCat = invCatFilter === 'ALL' || cat === invCatFilter;
                    const matchesQ = !q || String(item.name || '').toLowerCase().includes(q) || cat.toLowerCase().includes(q);
                    return matchesCat && matchesQ;
                  });
                  const allFilteredSelected = filteredInv.length > 0 && filteredInv.every((i: any) => selectedInvIds.includes(i.id));

                  return (
                    <div className="space-y-3">
                      {/* Category Filter Pills */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {invCats.map(cat => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setInvCatFilter(cat)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              invCatFilter === cat
                                ? 'bg-indigo-600/30 border-indigo-400 text-indigo-200'
                                : 'bg-[#080d19] border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {cat === 'ALL' ? `All (${inventoryItems.length})` : cat}
                          </button>
                        ))}
                      </div>

                      {/* Search + Bulk Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#080d19] p-2.5 rounded-xl border border-slate-800">
                        <div className="relative flex-1 min-w-[180px]">
                          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                          <input
                            type="text"
                            value={invSearch}
                            onChange={e => setInvSearch(e.target.value)}
                            placeholder="Search inventory items..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              if (allFilteredSelected) {
                                const fIds = new Set(filteredInv.map((i: any) => i.id));
                                setSelectedInvIds(prev => prev.filter(id => !fIds.has(id)));
                              } else {
                                setSelectedInvIds(Array.from(new Set([...selectedInvIds, ...filteredInv.map((i: any) => i.id)])));
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                          >
                            {allFilteredSelected ? 'Unselect All' : `Select All (${filteredInv.length})`}
                          </button>

                          {selectedInvIds.length > 0 && (
                            <button
                              type="button"
                              disabled={deletingInv}
                              onClick={() => handleDeleteInventoryItems(selectedInvIds)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 size={12} />
                              {deletingInv ? 'Deleting...' : `Delete Selected (${selectedInvIds.length})`}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={deletingInv}
                            onClick={() => handleDeleteInventoryItems(inventoryItems.map((i: any) => i.id))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Delete All
                          </button>
                        </div>
                      </div>

                      {/* Inventory Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto pr-1">
                        {filteredInv.map((item: any) => {
                          const checked = selectedInvIds.includes(item.id);
                          return (
                            <div
                              key={item.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                                checked
                                  ? 'bg-rose-950/20 border-rose-500/40'
                                  : 'bg-[#080d19] border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedInvIds(prev =>
                                      prev.includes(item.id) ? prev.filter(id => id !== item.id) : [...prev, item.id]
                                    )
                                  }
                                  className="w-3.5 h-3.5 accent-rose-500 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-white truncate">{item.name}</p>
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {item.category || item.sku || 'General'} · ₹{item.costPrice ?? item.unitCost ?? 0}
                                  </p>
                                </div>
                              </label>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[11px] font-black text-emerald-400">
                                  {item.currentQuantity ?? item.currentStock ?? 0} {item.unit || 'Pcs'}
                                </span>
                                <button
                                  type="button"
                                  title={`Remove ${item.name}`}
                                  onClick={() => handleDeleteInventoryItems([item.id], true)}
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 6B: Vendors / Suppliers */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-white">2. Vendors &amp; Suppliers ({vendors.length})</h3>
                    <p className="text-[11px] text-slate-400">Used for Purchase Orders &amp; WhatsApp restocking</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowVendorForm(v => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {showVendorForm ? <X size={14} /> : <Plus size={14} />}
                    {showVendorForm ? 'Close' : 'Add Vendor'}
                  </button>
                </div>

                {showVendorForm && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setVendorSaving(true);
                      try {
                        const res = await fetch('/api/hotel/vendor', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(vendorForm),
                        }).then(r => r.json());
                        if (res.success) {
                          notify('Vendor added!');
                          setShowVendorForm(false);
                          setVendorForm({ name: '', phone: '', email: '', category: 'Grocery & Kitchen', address: '', gstNumber: '' });
                          const updated = await fetch('/api/hotel/vendor').then(r => r.json());
                          if (updated?.success) setVendors(updated.data || []);
                        } else {
                          notify(res.error || res.message || 'Failed to add vendor', 'err');
                        }
                      } finally {
                        setVendorSaving(false);
                      }
                    }}
                    className="p-4 rounded-2xl bg-[#080d19] border border-slate-800 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Vendor / Supplier Name *</label>
                        <input required className={inputClass} value={vendorForm.name} onChange={e => setVendorForm({ ...vendorForm, name: e.target.value })} placeholder="e.g. Sharma Wholesale Mart" />
                      </div>
                      <div>
                        <label className={labelClass}>Mobile / WhatsApp Number</label>
                        <input className={inputClass} value={vendorForm.phone} onChange={e => setVendorForm({ ...vendorForm, phone: e.target.value })} placeholder="+91 9876543210" />
                      </div>
                      <div>
                        <label className={labelClass}>Category</label>
                        <input className={inputClass} value={vendorForm.category} onChange={e => setVendorForm({ ...vendorForm, category: e.target.value })} placeholder="Grocery, Dairy, Linen, etc." />
                      </div>
                      <div>
                        <label className={labelClass}>GSTIN (Optional)</label>
                        <input className={inputClass} value={vendorForm.gstNumber} onChange={e => setVendorForm({ ...vendorForm, gstNumber: e.target.value })} placeholder="22AAAAA0000A1Z5" />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowVendorForm(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
                      <button type="submit" disabled={vendorSaving} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">
                        {vendorSaving ? 'Saving...' : 'Save Vendor'}
                      </button>
                    </div>
                  </form>
                )}

                {vendors.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {vendors.map((v: any) => (
                      <div key={v.id} className="p-3 rounded-xl bg-[#080d19] border border-slate-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{v.name}</p>
                          <p className="text-[10px] text-slate-400 truncate">{v.category || 'Supplier'} · {v.phone || v.email || ''}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 7: WiFi, Guest Portal & House Rules */}
          {currentStep === 7 && (
            <div className="space-y-5">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 7 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">WiFi, Guest Portal & House Rules</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Automatically displayed on Room QR Standees, In-Room Tablets, and the Guest Portal.
                </p>
              </div>

              {/* Dedicated Guest / Room Portal Contact & Welcome Settings */}
              <div className="p-4 rounded-2xl bg-[#080d19] border border-cyan-500/30 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-black text-cyan-300 uppercase tracking-wider">
                      Guest &amp; Room Portal Header Settings
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Displayed at the top of the Room Portal Dashboard (/room-portal/dashboard) for guests to call Reception directly.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => savePropertySettings(false)}
                    disabled={saving}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Guest Portal'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={labelClass}>Reception / Front Desk Phone (Room Portal Header)</label>
                    <input
                      className={inputClass}
                      value={frontDeskPhone}
                      onChange={e => setFrontDeskPhone(e.target.value)}
                      placeholder="e.g. +91 98765 43210"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Emergency Contact Number</label>
                    <input
                      className={inputClass}
                      value={emergencyPhone}
                      onChange={e => setEmergencyPhone(e.target.value)}
                      placeholder="e.g. +91 98765 00000"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Room Portal Welcome Title</label>
                    <input
                      className={inputClass}
                      value={portalWelcomeTitle}
                      onChange={e => setPortalWelcomeTitle(e.target.value)}
                      placeholder="e.g. Welcome to Grand Hotel"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Room Portal Welcome Subtitle</label>
                    <input
                      className={inputClass}
                      value={portalWelcomeSubtitle}
                      onChange={e => setPortalWelcomeSubtitle(e.target.value)}
                      placeholder="e.g. How can we make your stay perfect?"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Hotel WiFi Name (SSID)</label>
                  <input className={inputClass} value={hotelWifiName} onChange={e => setHotelWifiName(e.target.value)} placeholder="e.g. Hotel_Guest_5G" />
                </div>
                <div>
                  <label className={labelClass}>Hotel WiFi Password</label>
                  <input className={inputClass} value={hotelWifiPassword} onChange={e => setHotelWifiPassword(e.target.value)} placeholder="e.g. Welcome@2026" />
                </div>
                <div>
                  <label className={labelClass}>Breakfast Timings</label>
                  <input className={inputClass} value={breakfastTimings} onChange={e => setBreakfastTimings(e.target.value)} placeholder="e.g. 7:30 AM – 10:30 AM" />
                </div>
                <div>
                  <label className={labelClass}>Swimming Pool / Spa Timings</label>
                  <input className={inputClass} value={poolTimings} onChange={e => setPoolTimings(e.target.value)} placeholder="e.g. 6:00 AM – 9:00 PM" />
                </div>
                <div>
                  <label className={labelClass}>Gym Timings</label>
                  <input className={inputClass} value={gymTimings} onChange={e => setGymTimings(e.target.value)} placeholder="e.g. 6:00 AM – 10:00 PM" />
                </div>
                <div>
                  <label className={labelClass}>Google Review Link (for QR / Tablet)</label>
                  <input className={inputClass} value={googleReviewUrl} onChange={e => setGoogleReviewUrl(e.target.value)} placeholder="https://g.page/r/..." />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Checkout & House Rules Note</label>
                  <input className={inputClass} value={checkoutPolicy} onChange={e => setCheckoutPolicy(e.target.value)} placeholder="e.g. Late checkout subject to availability. No smoking inside rooms." />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">Enable Guest Self-Service Portal</p>
                    <p className="text-[11px] text-slate-400">Guests can view bills & request services</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={guestPortalEnabled}
                    onChange={e => setGuestPortalEnabled(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-white">Restaurant Room Charging</p>
                    <p className="text-[11px] text-slate-400">Post restaurant bills directly to room folio</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={restaurantRoomChargingEnabled}
                    onChange={e => setRestaurantRoomChargingEnabled(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>
              </div>

              {/* Room Tablet & Guest Portal Ordering Timings */}
              <div className="p-4 rounded-2xl bg-[#080d19] border border-amber-500/30 space-y-3.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <p className="text-xs font-black text-amber-300 uppercase tracking-wider">
                      Room Tablet &amp; Guest Portal Food Ordering Hours
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Set when guests can place food/room-service orders. Outside these hours, Tablet &amp; Guest Portal automatically show &quot;Orders Closed&quot;.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={orderTimingsEnabled}
                    onChange={e => setOrderTimingsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 shrink-0 ml-3"
                  />
                </label>

                {orderTimingsEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                    <div>
                      <label className={labelClass}>Ordering Open Time</label>
                      <input
                        type="time"
                        className={inputClass}
                        value={orderOpenTime}
                        onChange={e => setOrderOpenTime(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Ordering Close Time</label>
                      <input
                        type="time"
                        className={inputClass}
                        value={orderCloseTime}
                        onChange={e => setOrderCloseTime(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Closed Message (Shown to Guests when Kitchen is Closed)</label>
                      <input
                        className={inputClass}
                        value={orderClosedMessage}
                        onChange={e => setOrderClosedMessage(e.target.value)}
                        placeholder="e.g. Kitchen is closed for the night. Ordering hours: 07:00 AM – 11:00 PM."
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  onClick={() => savePropertySettings(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Only
                </button>
                <button
                  onClick={() => savePropertySettings(true)}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  Save & Next Step <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 8: OTA & Gmail Sync (Multi-Email Support) */}
          {currentStep === 8 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 8 of {STEPS.length}</span>
                  <h2 className="text-xl font-black text-white mt-1">OTA &amp; Gmail Booking Auto-Sync</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Add as many Gmail accounts as you want — bookings from Booking.com, MakeMyTrip, Agoda &amp; Goibibo import from all of them.
                  </p>
                </div>
                {gmailAccounts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncAllEmailsNow}
                    disabled={syncingEmails}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {syncingEmails ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    {syncingEmails ? 'Syncing...' : `Sync All (${gmailAccounts.length})`}
                  </button>
                )}
              </div>

              {/* Connected Gmail Accounts List */}
              {gmailAccounts.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-300">Connected Gmail Accounts ({gmailAccounts.length})</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {gmailAccounts.map(acc => (
                      <div
                        key={acc.email}
                        className="p-3.5 rounded-xl bg-[#080d19] border border-emerald-500/30 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{acc.email}</p>
                            <p className="text-[10px] text-emerald-400 font-semibold">Auto-sync active</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveGmailAccount(acc.email)}
                          disabled={gmailSaving}
                          title="Remove this Gmail"
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Another Gmail Account Form */}
              <form onSubmit={handleAddGmailAccount} className="p-4 rounded-2xl bg-[#080d19] border border-slate-800 space-y-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-white flex items-center gap-2">
                    <Mail size={14} className="text-indigo-400" />
                    {gmailAccounts.length > 0 ? 'Add Another Gmail Account' : 'Connect Your First Gmail Account'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(true)}
                    className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                  >
                    How to get App Password?
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Gmail Address *</label>
                    <input
                      type="email"
                      required
                      className={inputClass}
                      value={newGmailEmail}
                      onChange={e => setNewGmailEmail(e.target.value)}
                      placeholder="e.g. bookings.hotel@gmail.com"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>16-Digit Gmail App Password *</label>
                    <input
                      type="password"
                      required
                      className={inputClass}
                      value={newGmailPass}
                      onChange={e => setNewGmailPass(e.target.value)}
                      placeholder="xxxx xxxx xxxx xxxx"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-slate-400">
                    You can add separate Gmails for Booking.com, MMT, Agoda, or personal desk.
                  </span>
                  <button
                    type="submit"
                    disabled={gmailSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {gmailSaving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    {gmailSaving ? 'Saving...' : 'Add Gmail'}
                  </button>
                </div>
              </form>

              <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-800/80 text-xs text-slate-400 flex items-center justify-between flex-wrap gap-2">
                <span>Need Channel Manager or Webhook URL setup?</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(true)}
                    className="text-indigo-400 hover:underline font-bold cursor-pointer"
                  >
                    Webhook &amp; Guide
                  </button>
                  <Link href="/hotel/channel-manager" className="inline-flex items-center gap-1 text-indigo-400 hover:underline font-bold">
                    Channel Manager <ExternalLink size={12} />
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* STEP 9: Travel Agents */}
          {currentStep === 9 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Step 9 of {STEPS.length}</span>
                  <h2 className="text-xl font-black text-white mt-1">Travel Agents & B2B Partners ({agents.length})</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Add travel agents who send bookings. They get their own portal & commission tracking.
                  </p>
                </div>
                <button
                  onClick={() => setShowAgentForm(v => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shrink-0"
                >
                  {showAgentForm ? <X size={14} /> : <Plus size={14} />}
                  {showAgentForm ? 'Close Form' : 'Add Travel Agent'}
                </button>
              </div>

              {showAgentForm && (
                <form onSubmit={handleCreateAgent} className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={labelClass}>Agent / Contact Name *</label>
                      <input required className={inputClass} value={agentForm.name} onChange={e => setAgentForm({ ...agentForm, name: e.target.value })} placeholder="e.g. Rajesh Gupta" />
                    </div>
                    <div>
                      <label className={labelClass}>Mobile Number *</label>
                      <input required className={inputClass} value={agentForm.phone} onChange={e => setAgentForm({ ...agentForm, phone: e.target.value })} placeholder="+91 9876543210" />
                    </div>
                    <div>
                      <label className={labelClass}>Agency / Company Name</label>
                      <input className={inputClass} value={agentForm.companyName} onChange={e => setAgentForm({ ...agentForm, companyName: e.target.value })} placeholder="e.g. Sunrise Travels" />
                    </div>
                    <div>
                      <label className={labelClass}>Email Address</label>
                      <input type="email" className={inputClass} value={agentForm.email} onChange={e => setAgentForm({ ...agentForm, email: e.target.value })} placeholder="agent@travelco.com" />
                    </div>
                    <div>
                      <label className={labelClass}>City</label>
                      <input className={inputClass} value={agentForm.city} onChange={e => setAgentForm({ ...agentForm, city: e.target.value })} placeholder="e.g. Delhi" />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className={labelClass}>Commission % *</label>
                        <input required type="number" min="0" max="50" className={inputClass} value={agentForm.commissionRate} onChange={e => setAgentForm({ ...agentForm, commissionRate: e.target.value })} />
                      </div>
                      <div>
                        <label className={labelClass}>Portal PIN *</label>
                        <input required maxLength={6} className={inputClass} value={agentForm.pinCode} onChange={e => setAgentForm({ ...agentForm, pinCode: e.target.value })} />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowAgentForm(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
                      Cancel
                    </button>
                    <button type="submit" disabled={agentSaving} className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold">
                      {agentSaving ? 'Saving...' : 'Save Agent'}
                    </button>
                  </div>
                </form>
              )}

              {agents.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                  No travel agents added yet. This step is optional — click &quot;Add Travel Agent&quot; if you work with B2B agents.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {agents.map((a: any) => (
                    <div key={a.id} className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-white">{a.name}</p>
                        <p className="text-[11px] text-slate-400">{a.companyName || a.city || 'Independent'} · {a.phone}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/15 text-violet-300">
                        {a.commissionRate ?? 10}% Comm
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 10: Bill & Receipt Control */}
          {currentStep === 10 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-rose-400 uppercase tracking-wider">Step 10 of 11</span>
                  <h2 className="text-xl font-black text-white mt-1">Bill &amp; Receipt Control</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Independently choose where bills and invoices are shown or sent, and where they are disabled.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const nextCfg = {
                        emailBills: true,
                        whatsappBills: true,
                        roomPortalBill: true,
                        guestPortalBill: true,
                        agentPortalBill: true,
                        publicBillLinks: true,
                      };
                      setBillControlConfig(nextCfg);
                      if (propertyId) {
                        const r = await fetch('/api/hotel/bill-visibility', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ propertyId, config: nextCfg }),
                        }).catch(() => null);
                        const d = await r?.json().catch(() => null);
                        if (d?.success) notify('All bill channels turned ON');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Turn All ON
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextCfg = {
                        emailBills: false,
                        whatsappBills: false,
                        roomPortalBill: false,
                        guestPortalBill: false,
                        agentPortalBill: false,
                        publicBillLinks: false,
                      };
                      setBillControlConfig(nextCfg);
                      if (propertyId) {
                        const r = await fetch('/api/hotel/bill-visibility', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ propertyId, config: nextCfg }),
                        }).catch(() => null);
                        const d = await r?.json().catch(() => null);
                        if (d?.success) notify('All bill channels turned OFF everywhere');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Turn All OFF
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {([
                  {
                    key: 'emailBills' as const,
                    title: 'Email Bills & Invoices',
                    desc: 'Send or block bill/invoice emails to guests.',
                  },
                  {
                    key: 'whatsappBills' as const,
                    title: 'WhatsApp & SMS Bills',
                    desc: 'Checkout, POS, Agent WhatsApp bills & payment SMS.',
                  },
                  {
                    key: 'roomPortalBill' as const,
                    title: 'Room Portal — My Bill',
                    desc: 'Show or hide "My Bill" menu & /room-portal/dashboard/bill.',
                  },
                  {
                    key: 'guestPortalBill' as const,
                    title: 'Guest Portal — Bill & Amounts',
                    desc: 'Show or hide "Bill" tab & booking amounts in /guest-portal.',
                  },
                  {
                    key: 'agentPortalBill' as const,
                    title: 'Agent Portal — Master Bill',
                    desc: 'Show or hide "Master Bill & Manifest" in /agent-portal.',
                  },
                  {
                    key: 'publicBillLinks' as const,
                    title: 'Public Bill Links (/bill & /invoice)',
                    desc: 'Allow or block direct /bill/... and /invoice/... links.',
                  },
                ]).map((item) => {
                  const enabled = billControlConfig[item.key];
                  return (
                    <label
                      key={item.key}
                      className={`flex items-center justify-between p-4 rounded-2xl bg-slate-950/70 border cursor-pointer transition-colors ${
                        enabled
                          ? 'border-emerald-500/40 hover:border-emerald-500/70'
                          : 'border-rose-500/50 bg-rose-950/10 hover:border-rose-500/80'
                      }`}
                    >
                      <div className="pr-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-bold text-white">{item.title}</p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                              enabled
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">{item.desc}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={async (e) => {
                          const nextVal = e.target.checked;
                          const nextCfg = { ...billControlConfig, [item.key]: nextVal };
                          setBillControlConfig(nextCfg);
                          if (propertyId) {
                            const r = await fetch('/api/hotel/bill-visibility', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ propertyId, config: nextCfg }),
                            }).catch(() => null);
                            const d = await r?.json().catch(() => null);
                            if (d?.success) {
                              notify(`${item.title} turned ${nextVal ? 'ON' : 'OFF'}`);
                            } else {
                              notify(d?.message || 'Failed to update setting', 'err');
                            }
                          }
                        }}
                        className="w-4 h-4 accent-emerald-500 shrink-0"
                      />
                    </label>
                  );
                })}
              </div>

              <label className={`flex items-center justify-between p-4 rounded-2xl bg-slate-950/70 border border-emerald-500/30 ${!billControlConfig.whatsappBills ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-emerald-500/60 transition-colors'}`}>
                <div className="pr-4">
                  <p className="text-sm font-bold text-emerald-300">Send WhatsApp Bill Receipt (hotel_order_receipt)</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {!billControlConfig.whatsappBills
                      ? 'Overridden because "WhatsApp & SMS Bills" is turned OFF above.'
                      : 'Turn ON to send checkout/order bill receipts on WhatsApp, or turn OFF to stop sending bills to guests.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!billControlConfig.whatsappBills}
                  checked={!billControlConfig.whatsappBills ? false : sendOrderReceiptEnabled}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setSendOrderReceiptEnabled(next);
                    if (propertyId) {
                      await fetch('/api/hotel/receipt-settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ propertyId, enabled: next }),
                      }).catch(() => {});
                      notify(next ? 'WhatsApp bill receipt turned ON' : 'WhatsApp bill receipt turned OFF');
                    }
                  }}
                  className="w-5 h-5 accent-emerald-500 shrink-0"
                />
              </label>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  onClick={() => savePropertySettings(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Only
                </button>
                <button
                  onClick={() => savePropertySettings(true)}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  Save &amp; Next Step <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 11: Messages & Credits */}
          {currentStep === 11 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Step 11 of {STEPS.length}</span>
                  <h2 className="text-xl font-black text-white mt-1">Messages &amp; Credit Recharge</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Check your free WhatsApp/SMS limit, remaining paid credits, and pay via UPI/Bank to recharge when your limit runs out.
                  </p>
                </div>
                <Link
                  href="/hotel/messages"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-bold"
                >
                  Open Full Page <ExternalLink size={13} />
                </Link>
              </div>

              <MessageCreditsPanel />
            </div>
          )}

          {/* STEP 12: Review, Quick Extras & User Guide */}
          {currentStep === 12 && (
            <div className="space-y-6">
              <div className="border-b border-slate-800 pb-4">
                <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Step 12 of {STEPS.length}</span>
                <h2 className="text-xl font-black text-white mt-1">Your PMS Setup Summary &amp; Next Steps</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Review what&apos;s ready, configure optional extras (Printers, QR Standees), and read the full User Guide.
                </p>
              </div>

              {/* Checklist Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { label: 'Property & Timings', ok: stepDone[1], step: 1, detail: propertyName || 'Not set' },
                  { label: 'Room Categories & Rooms', ok: stepDone[2], step: 2, detail: `${roomTypes.length} types, ${rooms.length} rooms` },
                  { label: 'Staff & Team Accounts', ok: stepDone[3], step: 3, detail: `${staffList.length} members` },
                  { label: 'Dining Floors & Tables', ok: stepDone[4], step: 4, detail: `${floors.length} floors, ${tables.length} tables` },
                  { label: 'Restaurant & Menu Items', ok: stepDone[5], step: 5, detail: `${menuCategories.length} cats, ${menuProducts.length} items` },
                  { label: 'Inventory & Vendors', ok: stepDone[6], step: 6, detail: `${inventoryItems.length} stock, ${vendors.length} vendors` },
                  { label: 'WiFi & Guest Portal', ok: stepDone[7], step: 7, detail: hotelWifiName ? `WiFi: ${hotelWifiName}` : 'Optional' },
                  { label: 'OTA / Gmail Sync', ok: stepDone[8], step: 8, detail: gmailAccounts.length > 0 ? `${gmailAccounts.length} Gmail(s)` : 'Optional' },
                  { label: 'Travel Agents', ok: stepDone[9], step: 9, detail: `${agents.length} agents` },
                  { label: 'Bill & Receipt Control', ok: stepDone[10], step: 10, detail: hideBillsEverywhere ? 'All Hidden' : `${activeBillChannelsCount}/6 Active` },
                ].map(item => (
                  <button
                    key={item.step}
                    onClick={() => setCurrentStep(item.step)}
                    className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-slate-700 flex items-center justify-between text-left transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      {item.ok ? (
                        <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
                      ) : (
                        <Circle size={18} className="text-slate-600 shrink-0" />
                      )}
                      <div>
                        <p className="text-xs font-bold text-white">{item.label}</p>
                        <p className="text-[11px] text-slate-400">{item.detail}</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-indigo-400">Edit</span>
                  </button>
                ))}
              </div>

              {/* Optional Existing Setup Links */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-300 uppercase tracking-wider">Optional Hardware & POS Setup</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Link href="/hotel/settings/printers" className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-indigo-500/40 flex items-center gap-3 transition-colors">
                    <Printer size={18} className="text-sky-400 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-white">Printers Setup</p>
                      <p className="text-[10px] text-slate-400">KOT & Bill printers</p>
                    </div>
                  </Link>
                  <Link href="/hotel/pos/products" className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-indigo-500/40 flex items-center gap-3 transition-colors">
                    <UtensilsCrossed size={18} className="text-orange-400 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-white">Menu & Products</p>
                      <p className="text-[10px] text-slate-400">Room service & cafe</p>
                    </div>
                  </Link>
                  <Link href="/hotel/rooms/qr-codes" className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-indigo-500/40 flex items-center gap-3 transition-colors">
                    <QrCode size={18} className="text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-white">Room QR Standees</p>
                      <p className="text-[10px] text-slate-400">Print QR for rooms</p>
                    </div>
                  </Link>
                </div>
              </div>

              {/* Big User Guide CTA */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-indigo-600/20 via-violet-600/15 to-emerald-600/20 border border-indigo-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <BookOpen size={18} className="text-amber-400" /> Complete PMS User Guide (How to Use)
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Learn step-by-step how to take bookings, check-in/out guests, run KOT/POS, manage staff & close Night Audit.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <Link
                    href="/hotel/guide"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition-colors"
                  >
                    Open User Guide <ArrowRight size={14} />
                  </Link>
                  <Link
                    href="/hotel"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                  >
                    Go to Dashboard
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Navigation Bar */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <button
              onClick={() => goToStep(Math.max(1, currentStep - 1))}
              disabled={currentStep === 1}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold disabled:opacity-30 transition-colors cursor-pointer"
            >
              <ChevronLeft size={15} /> Previous Step
            </button>

            <span className="text-xs font-bold text-slate-400">
              Step {currentStep} of {STEPS.length}
            </span>

            {currentStep < 12 ? (
              <button
                onClick={() => goToStep(Math.min(12, currentStep + 1))}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/20 transition-colors cursor-pointer"
              >
                Next: {STEPS[currentStep]?.title} <ChevronRight size={15} />
              </button>
            ) : (
              <Link
                href="/hotel/guide"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition-colors"
              >
                Open User Guide <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Existing Modals Reused */}
      {showCategoryModal && (
        <CategoryAddModal
          initialData={editingCategory}
          onClose={() => {
            setShowCategoryModal(false);
            setEditingCategory(null);
          }}
          onSave={handleSaveCategory}
        />
      )}

      {showRoomModal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm p-4 md:p-8 flex items-start justify-center animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowRoomModal(false);
              setEditingRoom(null);
            }
          }}
        >
          <div className="w-full max-w-5xl my-auto bg-[#0b1222] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
            <RoomAddModal
              roomTypes={roomTypes}
              initialRoom={editingRoom}
              onClose={() => {
                setShowRoomModal(false);
                setEditingRoom(null);
              }}
              onSave={handleSaveRoom}
            />
          </div>
        </div>
      )}

      <EmailBookingConfigModal
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        propertyId={propertyId}
        propertyCode={propertyCode}
        initialEmail={bookingEmail}
        isConfigured={hasGmailPassword}
        onSaved={savedEmail => {
          setBookingEmail(savedEmail);
          setHasGmailPassword(true);
          notify('Gmail OTA sync saved!');
        }}
      />
    </div>
  );
}
