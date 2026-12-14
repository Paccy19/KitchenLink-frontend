import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { fetchHomeServices } from '../../api/endpoints';
import { HOME_SERVICES } from '../../data/vendorTypes';
import ServiceScene, { SCENE_TONES } from './ServiceScene';

const PATHS = { food: '/', grocery: '/groceries', taxi: '/taxi', marketplace: '/marketplace' };

/**
 * Food, Groceries, Taxi and Marketplace: KitchenLink's four services, at the top of the
 * home page and of each service's page. Each opens its own marketplace;
 * Taxi says "Coming soon" until the server opens it (GET /home/services).
 * Each tile shows a small drawn scene of what the service does (ServiceScene).
 */
export default function ServiceSwitcher({ active = 'food', className = '' }) {
  const { data } = useQuery({ queryKey: ['home', 'services'], queryFn: fetchHomeServices, staleTime: 5 * 60 * 1000 });
  const live = new Map((data?.services ?? []).map((service) => [service.code, service]));
  return (
    <nav aria-label="Services" className={clsx('grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3', className)}>
      {HOME_SERVICES.map(({ code, label, description, icon: Icon }) => {
        const selected = active === code;
        const soon = live.get(code)?.status === 'coming_soon';
        return (
          <Link
            key={code}
            to={PATHS[code]}
            aria-current={selected ? 'page' : undefined}
            className={clsx(
              'group relative block overflow-hidden h-[104px] sm:h-[136px] rounded-2xl sm:rounded-3xl border text-left transition',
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
