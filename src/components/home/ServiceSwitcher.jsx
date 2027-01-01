import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, LayoutGrid } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { fetchHomeServices } from '../../api/endpoints';
import { HOME_SERVICES } from '../../data/vendorTypes';
import ServiceScene, { SCENE_TONES } from './ServiceScene';

// Food is the home page itself: "?service=food" marks it as chosen, so the
// browser's back button shows every service again.
const PATHS = { food: '/?service=food', grocery: '/groceries', taxi: '/taxi', marketplace: '/marketplace' };

/**
 * Food, Groceries, Taxi and Marketplace: KitchenLink's four services, at the top of the
 * home page and of each service's page. Each opens its own marketplace;
 * Taxi says "Coming soon" until the server opens it (GET /home/services).
 * Each tile shows a small drawn scene of what the service does (ServiceScene).
 *
 * Once a service is chosen (its own page, or Food tapped on the home page),
 * only its tile stays, beside "All services", which goes back to the home
 * page with every service.
 */
export default function ServiceSwitcher({ active = 'food', className = '' }) {
  const { data } = useQuery({ queryKey: ['home', 'services'], queryFn: fetchHomeServices, staleTime: 5 * 60 * 1000 });
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const live = new Map((data?.services ?? []).map((service) => [service.code, service]));
  const chosen = active !== 'food' || searchParams.get('service') === 'food';
  // The tile just tapped: the others fade away first, then its page opens.
  const [leaving, setLeaving] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pick = (event, code) => {
    // Only on the home page's full row (a chosen service shows no other tiles).
    if (chosen) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setLeaving(code);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setLeaving(null); navigate(PATHS[code]); }, still ? 0 : 280);
  };
  const shown = chosen ? HOME_SERVICES.filter(({ code }) => code === active) : HOME_SERVICES;
  return (
    <nav
      aria-label="Services"
      className={clsx('grid gap-2 sm:gap-3', chosen ? 'grid-cols-[auto_1fr]' : 'grid-cols-2 lg:grid-cols-4', className)}
    >
      {chosen && (
        <Link
          to="/"
          data-testid="all-services"
          className="flex flex-col items-center justify-center gap-1 w-[84px] sm:w-[120px] h-[104px] sm:h-[136px] rounded-2xl sm:rounded-3xl border border-[#e7d9c9] bg-white text-[#2b1206] font-black text-xs sm:text-sm text-center hover:border-[#b5652b] hover:shadow-md transition"
        >
          <span className="flex items-center gap-0.5 text-[#b5652b]">
            <ArrowLeft aria-hidden="true" className="w-4 h-4" />
            <LayoutGrid aria-hidden="true" className="w-5 h-5" />
          </span>
          All services
        </Link>
      )}
      {shown.map(({ code, label, description, icon: Icon }) => {
        const selected = active === code;
        const soon = live.get(code)?.status === 'coming_soon';
        return (
          <Link
            key={code}
            to={PATHS[code]}
            aria-current={selected ? 'page' : undefined}
            onClick={(event) => pick(event, code)}
            className={clsx(
              'group relative block overflow-hidden h-[104px] sm:h-[136px] rounded-2xl sm:rounded-3xl border text-left transition-all duration-300 ease-out',
              leaving && leaving !== code && 'opacity-0 scale-90 pointer-events-none',
              leaving === code && 'scale-[1.02] shadow-lg',
              selected
                ? 'bg-[#2b1206] border-[#2b1206] text-white shadow-lg shadow-[#2b1206]/25'
                : clsx(SCENE_TONES[code]?.tint, 'border-transparent text-[#2b1206] hover:border-[#b5652b] hover:shadow-md'),
            )}
          >
            <ServiceScene code={code} selected={selected} />
            <span className="relative z-10 block p-3 sm:p-4 max-w-[78%] sm:max-w-[52%]">
              <span className="flex items-center gap-1.5 font-black text-sm sm:text-lg">
                <Icon aria-hidden="true" className={clsx('hidden sm:block w-5 h-5 flex-shrink-0', selected ? 'text-white' : 'text-[#b5652b]')} />
                {label}
              </span>
              <span className={clsx('hidden sm:block mt-0.5 text-xs leading-snug', selected ? 'text-white/75' : 'text-stone-600')}>{description}</span>
            </span>
            {soon && (
              <span className="absolute top-2 right-2 z-10 rounded-full bg-[#f28c18] px-2 py-0.5 text-[10px] font-black text-white">Coming soon</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
