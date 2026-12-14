'use client';

import React from 'react';
import Link from 'next/link';

const CYAN = '#00c8ff';
const CYAN2 = '#0099e6';

const FOOTER_CONTACT = {
  address: 'Saulikhad · Gutkar · Rani Bain, Mandi (HP)',
  phones: [
    { label: '+91-86798-00074', tel: '+918679800074' },
    { label: '+91-86794-00014', tel: '+918679400014' },
  ],
  email: 'info@detailinggarage.in',
  websiteLabel: 'www.detailinggarage.in',
  websiteUrl: 'https://www.detailinggarage.in',
};

export function PremiumFooter() {
  const [settings, setSettings] = React.useState<any>(null);

  React.useEffect(() => {
    fetch('/api/website/settings')
      .then(res => res.json())
      .then(json => {
        if (json.success) setSettings(json.data);
      })
      .catch(() => {});
  }, []);

  const hotelName = settings?.hotelName || 'OrderMint PMS';

  const footerLinks = {
    Product: [
      { name: 'Features', href: '/features' },
      { name: 'Pricing', href: '/pricing' },
      { name: 'Contact', href: '/contact' },
    ],
    Company: [
      { name: 'About Us', href: '/about' },
      { name: 'Blog', href: '/blog' },
      { name: 'Support', href: '/contact' },
    ],
    Legal: [
      { name: 'Privacy Policy', href: '/privacy' },
      { name: 'Terms of Service', href: '/terms' },
      { name: 'Cookie Policy', href: '/cookies' },
    ],
  };

  return (
    <footer className="bg-[#03060c] pt-12 pb-8 border-t border-white/[0.06] text-slate-400">
      <div className="container mx-auto px-6 max-w-6xl">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-8 mb-10 items-start">
          
          {/* Brand Col */}
          <div className="md:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2.5 mb-3 group">
              {settings?.logoUrl ? (
                <img 
                  src={settings.logoUrl} 
                  alt={hotelName} 
                  className="h-7 w-auto object-contain brightness-0 invert opacity-90 transition-transform group-hover:scale-105" 
                />
              ) : (
                <div className="flex items-center gap-2">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center font-black text-black text-xs"
                    style={{ background: `linear-gradient(135deg, ${CYAN2}, ${CYAN})` }}
                  >
                    OM
                  </div>
                  <span className="text-base font-extrabold text-white tracking-tight group-hover:text-[#00c8ff] transition-colors">
                    {hotelName}
                  </span>
                </div>
              )}
            </Link>

            <p className="text-xs text-slate-500 max-w-xs mb-4 leading-relaxed">
              {settings?.tagline || 'All-in-one hotel management platform designed to scale operations and maximize revenue.'}
            </p>

            {/* Business contact details — fixed here so an old address saved in Website Settings can't override them */}
            <ul className="space-y-1.5 text-xs text-slate-500">
              <li className="flex items-start gap-2">
                <span aria-hidden>📍</span>
                <span>{FOOTER_CONTACT.address}</span>
              </li>
              <li className="flex items-start gap-2">
                <span aria-hidden>📞</span>
                <span>
                  {FOOTER_CONTACT.phones.map((ph, i) => (
                    <React.Fragment key={ph.tel}>
                      {i > 0 && ' · '}
                      <a href={`tel:${ph.tel}`} className="hover:text-[#00c8ff] transition-colors">{ph.label}</a>
                    </React.Fragment>
                  ))}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span aria-hidden>✉️</span>
                <a href={`mailto:${FOOTER_CONTACT.email}`} className="hover:text-[#00c8ff] transition-colors">{FOOTER_CONTACT.email}</a>
              </li>
              <li className="flex items-start gap-2">
                <span aria-hidden>🌐</span>
                <a href={FOOTER_CONTACT.websiteUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[#00c8ff] transition-colors">{FOOTER_CONTACT.websiteLabel}</a>
              </li>
            </ul>
          </div>

          {/* Links: Product */}
          <div>
            <h4 className="font-bold text-white mb-3 uppercase tracking-wider text-[11px]">Product</h4>
            <ul className="space-y-2 text-xs">
              {footerLinks.Product.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-slate-400 hover:text-[#00c8ff] transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Links: Company */}
          <div>
            <h4 className="font-bold text-white mb-3 uppercase tracking-wider text-[11px]">Company</h4>
            <ul className="space-y-2 text-xs">
              {footerLinks.Company.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-slate-400 hover:text-[#00c8ff] transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Links: Legal */}
          <div>
            <h4 className="font-bold text-white mb-3 uppercase tracking-wider text-[11px]">Legal</h4>
            <ul className="space-y-2 text-xs">
              {footerLinks.Legal.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-slate-400 hover:text-[#00c8ff] transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="border-t border-white/[0.05] pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <p className="text-slate-500 text-[11px]">
            © {new Date().getFullYear()} {hotelName}. All rights reserved.
          </p>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 text-[10px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
              All Systems Operational
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
