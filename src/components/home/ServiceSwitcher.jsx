import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { fetchHomeServices } from '../../api/endpoints';
import { SERVICES } from '../../data/vendorTypes';

const PATHS = { food: '/', grocery: '/groceries', taxi: '/taxi' };

/**
 * Food, Groceries and Taxi: KitchenLink's three services, at the top of the
 * home page and of each service's page. Each opens its own marketplace;
 * Taxi says "Coming soon" until the server opens it (GET /home/services).
 */
export default function ServiceSwitcher({ active = 'food', className = '' }) {
  const { data } = useQuery({ queryKey: ['home', 'services'], queryFn: fetchHomeServices, staleTime: 5 * 60 * 1000 });
  const live = new Map((data?.services ?? []).map((service) => [service.code, service]));
  return (
    <nav aria-label="Services" className={clsx('grid grid-cols-3 gap-2 sm:gap-3', className)}>
      {SERVICES.map(({ code, label, description, icon: Icon }) => {
        const selected = active === code;
        const soon = live.get(code)?.status === 'coming_soon';
        return (
          <Link
            key={code}
            to={PATHS[code]}
            aria-current={selected ? 'page' : undefined}
            className={clsx(
              'group relative flex flex-col sm:flex-row items-center sm:items-start gap-2 sm:gap-3 rounded-2xl sm:rounded-3xl border px-2 py-3 sm:p-4 text-center sm:text-left transition',
              selected
                ? 'bg-[#2b1206] border-[#2b1206] text-white shadow-lg shadow-[#2b1206]/20'
                : 'bg-white border-stone-200 text-[#2b1206] hover:border-[#b5652b] hover:shadow-md',
            )}
          >
            <span className={clsx('w-10 h-10 sm:w-12 sm:h-12 flex-shrink-0 rounded-2xl flex items-center justify-center', selected ? 'bg-white/15' : 'bg-[#fbeee0]')}>
              <Icon className={clsx('w-5 h-5 sm:w-6 sm:h-6', selected ? 'text-white' : 'text-[#b5652b]')} />
            </span>
            <span className="min-w-0">
              <span className="block font-black text-sm sm:text-base">{label}</span>
              <span className={clsx('hidden sm:block text-xs leading-snug', selected ? 'text-white/75' : 'text-stone-500')}>{description}</span>
            </span>
            {soon && (
              <span className="absolute -top-2 right-2 rounded-full bg-[#f28c18] px-2 py-0.5 text-[10px] font-black text-white">Coming soon</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
