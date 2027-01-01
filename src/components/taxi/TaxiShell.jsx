import React from 'react';
import { NavLink } from 'react-router-dom';
import { BadgeCheck, CarFront, LogIn, Star } from 'lucide-react';
import ServiceSwitcher from '../home/ServiceSwitcher';
import ServiceSearch from '../search/ServiceSearch';
import { useAuth } from '../../context/AuthContext';
import { findLabel, useTaxiCategory } from './taxiCategories';

/**
 * The Taxi pages' frame: the services, the hero (Taxi / Ride / Move in/out),
 * then Find / My rides / Drive for the chosen category.
 */
export default function TaxiShell({ children, title, subtitle, hero }) {
  const { service, kind, query } = useTaxiCategory();
  const TABS = [
    { to: `/taxi${query}`, label: findLabel(service, kind), end: true },
    { to: `/taxi/bookings${query}`, label: 'My rides' },
    { to: '/taxi/drive', label: 'Drive' },
  ];
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
      <ServiceSwitcher active="taxi" />
      {/* With a hero the search is in it (TaxiHero); the other tabs keep it here. */}
      {!hero && <ServiceSearch service="taxi" label="Search in Taxi" placeholder="Search in Taxi: a place, a ride, a vehicle…" className="mt-3" />}
      {hero && <div className="mt-4 sm:mt-6">{hero}</div>}
      <nav aria-label="Taxi" className="mt-5 flex gap-1 rounded-2xl bg-stone-100 p-1 w-full sm:w-auto sm:inline-flex">
        {TABS.map((tab) => (
          <NavLink
            key={tab.label}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => `flex-1 sm:flex-none text-center px-4 py-2 rounded-xl text-sm font-extrabold transition ${isActive ? 'bg-white text-gray-900 shadow-sm' : 'text-stone-500 hover:text-gray-900'}`}
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      {title && (
        <div className="mt-5">
          <h1 className="font-display text-3xl sm:text-4xl text-[#2b1206]">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-stone-500 max-w-2xl">{subtitle}</p>}
        </div>
      )}
      <div className="mt-5">{children}</div>
    </div>
  );
}

/** Shown instead of a page that needs an account. */
export function SignInFirst({ message }) {
  const { openAuthModal } = useAuth();
  return (
    <div className="rounded-3xl bg-white border border-stone-200 p-8 text-center">
      <p className="font-extrabold text-gray-900">Sign in to continue</p>
      <p className="mt-1 text-sm text-stone-500">{message}</p>
      <button type="button" onClick={openAuthModal} className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm">
        <LogIn className="w-4 h-4" /> Sign in
      </button>
    </div>
  );
}

/** The driver as passengers see them: photo, first name, verified, rating, car. */
export function DriverBadge({ driver, compact = false }) {
  if (!driver) return null;
  const car = [driver.vehicle?.colour, driver.vehicle?.make, driver.vehicle?.model].filter(Boolean).join(' ');
  return (
    <div className="flex items-center gap-3 min-w-0">
      {driver.profile_photo_url
        ? <img src={driver.profile_photo_url} alt="" className={`${compact ? 'w-9 h-9' : 'w-12 h-12'} rounded-2xl object-cover flex-shrink-0`} />
        : <span className={`${compact ? 'w-9 h-9' : 'w-12 h-12'} rounded-2xl bg-[#fbeee0] flex items-center justify-center flex-shrink-0`}><CarFront className="w-5 h-5 text-[#b5652b]" /></span>}
      <div className="min-w-0">
        <p className="font-extrabold text-sm text-gray-900 flex items-center gap-1.5">
          {driver.name}
          {driver.verified && <BadgeCheck className="w-4 h-4 text-emerald-600" aria-label="Verified driver" />}
          {driver.rating != null && <span className="inline-flex items-center gap-0.5 text-xs font-bold text-stone-500"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />{driver.rating}</span>}
        </p>
        {car && <p className="text-xs text-stone-500 truncate">{car}</p>}
      </div>
    </div>
  );
}

export const timeText = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const rwf = (n) => `RWF ${Number(n || 0).toLocaleString()}`;
