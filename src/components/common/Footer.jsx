import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CarFront, ShoppingBasket, Store, UtensilsCrossed } from 'lucide-react';
import { usePageService } from '../../lib/currentService';

// Explicit colours (not stone-*), so the dark theme leaves the footer as it is.
// The links follow the service being used: Food, Groceries, Taxi or Marketplace.
const FOOTERS = {
  food: {
    icon: UtensilsCrossed,
    links: [
      { to: '/vendors', label: 'Kitchens' },
      { to: '/vendors?events=1', label: 'Big events' },
      { to: '/orders', label: 'My orders' },
      { to: '/support', label: 'Help' },
      { to: '/vendor-register', label: 'Sell on KitchenLink' },
      { to: '/login', label: 'Sign in' },
    ],
  },
  grocery: {
    icon: ShoppingBasket,
    tagline: 'Groceries',
    links: [
      { to: '/groceries', label: 'Grocery shops' },
      { to: '/orders', label: 'My orders' },
      { to: '/support', label: 'Help' },
      { to: '/vendor-register?service=grocery', label: 'Sell your groceries' },
      { to: '/login', label: 'Sign in' },
    ],
  },
  taxi: {
    icon: CarFront,
    tagline: 'Taxi',
    links: [
      { to: '/taxi?service=taxi', label: 'Taxi' },
      { to: '/taxi?service=ride', label: 'Ride' },
      { to: '/taxi?service=move', label: 'Move in/out' },
      { to: '/taxi/bookings', label: 'My rides' },
      { to: '/taxi/drive', label: 'Drive with KitchenLink' },
      { to: '/support', label: 'Help' },
      { to: '/login', label: 'Sign in' },
    ],
  },
  marketplace: {
    icon: Store,
    tagline: 'Marketplace',
    links: [
      { to: '/marketplace', label: 'All products' },
      { to: '/vendors', label: 'Kitchens' },
      { to: '/orders', label: 'My orders' },
      { to: '/support', label: 'Help' },
      { to: '/vendor-register', label: 'Open a store' },
      { to: '/login', label: 'Sign in' },
    ],
  },
};

/** The service of the page being shown: from its address, or what a store page said it is. */
function useFooterService() {
  const { pathname } = useLocation();
  const pageService = usePageService();
  if (pathname.startsWith('/taxi')) return 'taxi';
  if (pathname.startsWith('/groceries')) return 'grocery';
  if (pathname.startsWith('/marketplace')) return 'marketplace';
  if (/^\/vendor\/[^/]+\/store/.test(pathname) && pageService === 'grocery') return 'grocery';
  return 'food';
}

/** One compact band: brand, the links people use for this service, copyright. */
export default function Footer() {
  const service = useFooterService();
  const { icon: Icon, tagline, links } = FOOTERS[service];
  return (
    <footer className="bg-[#2b1206] text-[#d9bda6] border-t-2 border-[#f28c18]/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-[#3d1b0c] border border-[#f28c18]/25 flex items-center justify-center">
            <Icon className="w-4 h-4 text-[#f7a23b]" />
          </span>
          <span className="font-extrabold text-white">
            Kitchen<span className="text-[#f28c18]">Link</span>
            {tagline && <span className="ml-1.5 text-xs font-bold text-[#d9bda6]">{tagline}</span>}
          </span>
        </Link>
        <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold">
          {links.map((link) => (
            <Link key={link.to} to={link.to} className="hover:text-[#f7a23b] transition">
              {link.label}
            </Link>
          ))}
        </nav>
        <p className="text-[11px] text-[#b39580]">© {new Date().getFullYear()} KitchenLink · Kigali, Rwanda</p>
      </div>
    </footer>
  );
}
