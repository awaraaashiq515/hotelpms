'use client';

// About OrderMint PMS. Replaces a hotel-guest template ("Founded 2008", "200+ Luxury Rooms",
// "Executive Chef", "Book Your Stay") that described a hotel, not this software company.

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Building2, Cloud, MapPin, ShieldCheck, Headphones, Layers, Phone, Mail } from 'lucide-react';

const BG      = '#080d18';
const CARD_BG = '#0f172a';
const ROSE    = '#e8a0a0';
const CYAN    = '#00c8ff';

const HIGHLIGHTS = [
  { value: 'Cloud', label: 'Browser, Windows, Mac & Android' },
  { value: 'GST', label: 'Indian tax-ready invoicing' },
  { value: 'OTA', label: '2-way channel manager' },
  { value: 'Mandi', label: 'Built in Himachal Pradesh' },
];

const PRODUCTS = [
  {
    icon: Building2,
    name: 'OrderMint PMS',
    url: 'https://ordermintpms.in',
    text: 'Hotel property management: front desk and tape chart, reservations, housekeeping, folios, GST billing, channel manager and night audit.',
  },
  {
    icon: Layers,
    name: 'OrderMint POS',
    url: 'https://ordermint.in',
    text: 'Restaurant, bar and café point of sale with KOT, tables, inventory and staff — and room-charge posting into the PMS.',
  },
];

const VALUES = [
  {
    icon: Headphones,
    title: 'Built with Hoteliers',
    desc: 'Every screen is shaped by the people who run front desks, kitchens and housekeeping every day — not by a checklist.',
  },
  {
    icon: ShieldCheck,
    title: 'Your Data, Protected',
    desc: 'Role-based access for every staff member, masked guest IDs and secure cloud hosting. Your guest data is never sold.',
  },
  {
    icon: Cloud,
    title: 'Works Where You Work',
    desc: 'Run the property from a browser, desktop app or phone — with offline support for the front desk when the internet drops.',
  },
];

export default function AboutPage() {
  return (
    <main style={{ background: BG, color: '#fff', minHeight: '100vh' }}>

      {/* ══ HERO ══════════════════════════════════════════════════ */}
      <section className="relative pt-32 pb-24 overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[400px] rounded-full blur-[140px]"
            style={{ background: 'rgba(232,160,160,0.09)' }} />
        </div>
        <div className="container mx-auto px-6 max-w-4xl relative z-10">
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.2em] mb-6 border"
            style={{ background: 'rgba(232,160,160,0.1)', borderColor: `${ROSE}30`, color: ROSE }}>
            About Us
          </span>
          <h1 className="text-5xl md:text-6xl font-black tracking-tight leading-tight mb-6">
            Hotel Software,{' '}
            <span style={{ background: `linear-gradient(135deg,${ROSE},#f0c8c8)`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              Built in the Hills
            </span>
          </h1>
          <p className="text-lg max-w-2xl" style={{ color: 'rgba(255,255,255,0.5)' }}>
            OrderMint PMS is made by OrderMint Solutions in Mandi, Himachal Pradesh. We build cloud software
            that lets hotels, resorts and restaurants run their front desk, rooms, kitchen and billing from one place.
          </p>
        </div>
      </section>

      {/* ══ HIGHLIGHTS ════════════════════════════════════════════ */}
      <section className="border-y py-14" style={{ borderColor: 'rgba(255,255,255,0.06)', background: 'rgba(15,23,42,0.7)' }}>
        <div className="container mx-auto px-6 max-w-5xl">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {HIGHLIGHTS.map((h) => (
              <div key={h.label}>
                <div className="text-3xl font-black mb-1" style={{ color: ROSE }}>{h.value}</div>
                <div className="text-xs font-semibold uppercase tracking-widest text-slate-500">{h.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══ STORY ═════════════════════════════════════════════════ */}
      <section className="py-24">
        <div className="container mx-auto px-6 max-w-6xl grid md:grid-cols-2 gap-16 items-start">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] mb-4 block" style={{ color: ROSE }}>Our Story</span>
            <h2 className="text-3xl md:text-4xl font-black mb-6 leading-tight">Why We Built OrderMint</h2>
            <div className="space-y-4 text-[15px] leading-7" style={{ color: 'rgba(255,255,255,0.6)' }}>
              <p>
                OrderMint was founded by <strong className="text-white">Ritesh Grover</strong>, a Mandi-based entrepreneur who
                also runs hospitality and automotive businesses in the region. Running properties first-hand showed how much
                time is lost to paper registers, separate billing systems and manual OTA updates.
              </p>
              <p>
                OrderMint POS came first, for restaurants and bars. OrderMint PMS followed, bringing the same simplicity to
                hotels — so a single team can manage rooms, guests, food orders and GST invoices without juggling software.
              </p>
              <p>
                We set up every property personally: room inventory, rate plans, printers and staff training are part of onboarding.
              </p>
            </div>
            <Link href="/contact"
              className="inline-flex items-center gap-2 mt-8 px-6 py-3 rounded-xl text-sm font-bold text-black"
              style={{ background: `linear-gradient(135deg,#0099e6,${CYAN})` }}>
              Book a Free Demo <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="space-y-4">
            {PRODUCTS.map((p) => (
              <a key={p.name} href={p.url} target="_blank" rel="noopener noreferrer"
                className="block p-6 rounded-2xl border border-slate-800 hover:border-slate-700 transition-all"
                style={{ background: CARD_BG }}>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(0,200,255,0.1)', color: CYAN }}>
                    <p.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-white">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.url.replace('https://', '')}</div>
                  </div>
                </div>
                <p className="text-sm leading-6 text-slate-400">{p.text}</p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ══ VALUES ════════════════════════════════════════════════ */}
      <section className="py-20 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        <div className="container mx-auto px-6 max-w-6xl">
          <div className="text-center mb-12">
            <span className="text-xs font-bold uppercase tracking-[0.2em] mb-3 block" style={{ color: ROSE }}>What We Stand For</span>
            <h2 className="text-3xl md:text-4xl font-black">How We Work</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {VALUES.map((v) => (
              <div key={v.title} className="p-7 rounded-2xl border border-slate-800" style={{ background: CARD_BG }}>
                <div className="w-11 h-11 rounded-xl flex items-center justify-center mb-5" style={{ background: 'rgba(232,160,160,0.1)', color: ROSE }}>
                  <v.icon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold mb-2">{v.title}</h3>
                <p className="text-sm leading-6 text-slate-400">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══ CONTACT STRIP ═════════════════════════════════════════ */}
      <section className="py-20">
        <div className="container mx-auto px-6 max-w-4xl text-center">
          <h2 className="text-3xl md:text-4xl font-black mb-4">Talk to Us</h2>
          <p className="mb-8" style={{ color: 'rgba(255,255,255,0.5)' }}>
            See OrderMint PMS running on your own rooms and rates in a live demo.
          </p>
          <div className="flex flex-wrap justify-center gap-6 text-sm text-slate-300 mb-8">
            <span className="inline-flex items-center gap-2"><MapPin className="w-4 h-4" style={{ color: ROSE }} /> Mandi, Himachal Pradesh</span>
            <a href="tel:+918679800074" className="inline-flex items-center gap-2 hover:text-white"><Phone className="w-4 h-4" style={{ color: ROSE }} /> +91-86798-00074</a>
            <a href="mailto:support@ordermintpms.in" className="inline-flex items-center gap-2 hover:text-white"><Mail className="w-4 h-4" style={{ color: ROSE }} /> support@ordermintpms.in</a>
          </div>
          <Link href="/contact"
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl text-sm font-bold text-black"
            style={{ background: `linear-gradient(135deg,#0099e6,${CYAN})` }}>
            Contact Our Team <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </main>
  );
}
