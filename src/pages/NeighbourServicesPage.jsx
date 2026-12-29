import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarCheck,
  Car,
  Check,
  Clock,
  Flower2,
  Loader2,
  MapPin,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  Scissors,
  Search,
  Shirt,
  Sparkles,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { neighbourApi, neighbourToken } from '../api/neighbourApi';
import { useAuth } from '../context/AuthContext';
import { useLocation as useUserLocation } from '../context/LocationContext';
import KitchenLocationFields from '../components/vendor-dashboard/KitchenLocationFields';
import { useLanguage } from '../i18n/LanguageContext';
import { ServiceChoices, PriceSummary, ServiceConfigEditor, SimpleServiceEditor, isSimpleConfig, toSimpleConfig, combineTemplates, FORM_WORDS_DEFAULT, configBody, itemLines, MODEL_LABEL } from '../components/neighbour/ServiceMenuParts';
import { shrinkImage } from '../utils/shrinkImage';
import { CarRentalFind, VehicleSheet, RentalBooking, MyFleet } from '../components/neighbour/CarRental';

/**
 * MY NEIGHBOUR → NEARBY SERVICES. People book a barber, a salon, laundry, a
 * car wash, home cleaning or a massage near them (or any service a provider
 * added), pick a free time, and pay by mobile money in the app. Providers
 * list their services with a fixed price, how long it takes, where and when
 * they work. The server decides the free times, fees and refunds; this page
 * shows what it returns and sends the person's choices.
 */

const rwf = (n) => `RWF ${Number(n || 0).toLocaleString()}`;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CATEGORY_ICON = { barbershop: Scissors, beauty_salon: Sparkles, laundry: Shirt, car_wash: Car, home_cleaning: Wrench, spa_massage: Flower2 };
const STATUS_LABEL = {
  quote_requested: 'Waiting for a price',
  quoted: 'Price sent',
  requested: 'Waiting for the owner',
  active: 'Car out',
  returned: 'Car returned',
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  completed: 'Done',
  cancelled: 'Cancelled',
  expired: 'Not paid in time',
};
const STATUS_STYLE = {
  quote_requested: 'bg-amber-50 text-amber-800',
  quoted: 'bg-amber-50 text-amber-800',
  requested: 'bg-amber-50 text-amber-800',
  active: 'bg-sky-50 text-sky-800',
  returned: 'bg-amber-50 text-amber-800',
  pending_payment: 'bg-amber-50 text-amber-800',
  confirmed: 'bg-emerald-50 text-emerald-800',
  completed: 'bg-stone-100 text-stone-700',
  cancelled: 'bg-red-50 text-red-700',
  expired: 'bg-stone-100 text-stone-500',
};
const durationText = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};
// Rwanda time (UTC+2), whatever the browser's clock says.
const rwandaParts = (iso) => {
  const d = new Date(new Date(iso).getTime() + 2 * 3600000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16), day: d.getUTCDay() };
};
const whenText = (iso) => {
  const { date, time, day } = rwandaParts(iso);
  const [, m, d] = date.split('-');
  return `${DAY_NAMES[day]} ${Number(d)}/${Number(m)} at ${time}`;
};
const hoursText = (hours = []) => {
  if (!hours.length) return '';
  const byTime = new Map();
  for (const h of hours) {
    const key = `${h.open}–${h.close}`;
    byTime.set(key, [...(byTime.get(key) || []), h.day]);
  }
  return [...byTime.entries()].map(([time, days]) => `${days.sort().map((d) => DAY_NAMES[d]).join(', ')} ${time}`).join(' · ');
};
const inputClass = 'w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813] bg-white';
const btnPrimary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold disabled:opacity-50';
const btnSoft = 'inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold hover:bg-stone-200 disabled:opacity-50';

/*
 * Prices also in another currency (display only: everything is paid in RWF).
 * KitchenLink turns currencies on; the server writes each "≈" text
 * (`price_equivalents`, `total_equivalents`); the customer's choice stays in
 * this browser.
 */
const CURRENCY_KEY = 'kl_service_currency';
const currencyListeners = new Set();
const readCurrency = () => { try { return localStorage.getItem(CURRENCY_KEY) || ''; } catch { return ''; } };
const subscribeCurrency = (fn) => {
  currencyListeners.add(fn);
  window.addEventListener('storage', fn);
  return () => { currencyListeners.delete(fn); window.removeEventListener('storage', fn); };
};
const setShownCurrency = (code) => {
  try { if (code) localStorage.setItem(CURRENCY_KEY, code); else localStorage.removeItem(CURRENCY_KEY); } catch { /* private mode */ }
  currencyListeners.forEach((fn) => fn());
};
const useShownCurrency = () => useSyncExternalStore(subscribeCurrency, readCurrency, () => '');

/** The "≈" text for the chosen currency, when there is one. */
function Equivalent({ of: map, className = 'block text-[11px] font-semibold text-stone-500' }) {
  const code = useShownCurrency();
  const text = code && map ? map[code] : null;
  return text ? <span className={className}>{text}</span> : null;
}

/** "Also show prices in": only when KitchenLink turned on other currencies. */
function CurrencyPicker({ currencies = [] }) {
  const code = useShownCurrency();
  if (!currencies.length) return null;
  const chosen = currencies.find((c) => c.code === code);
  return (
    <label className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
      <span className="font-bold text-stone-700">Also show prices in</span>
      <select value={chosen ? code : ''} onChange={(e) => setShownCurrency(e.target.value)} className="px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs font-semibold">
        <option value="">RWF only</option>
        {currencies.map((c) => <option key={c.code} value={c.code} data-no-translate>{c.code} · {c.name}</option>)}
      </select>
      {chosen && <span>{`${chosen.rate_label}. You always pay in RWF.`}</span>}
    </label>
  );
}

const TABS = [
  ['find', 'Find'],
  ['bookings', 'Bookings'],
  ['mine', 'My services'],
  ['earnings', 'Earnings'],
];

export default function NeighbourServicesPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'find';
  const serviceId = params.get('service') || '';
  const bookingId = params.get('booking') || '';
  const vehicleId = params.get('vehicle') || '';
  const setParam = (patch) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };

  if (!neighbourToken()) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <Scissors className="w-10 h-10 mx-auto text-[#8a5332]" />
        <h1 className="mt-4 text-2xl font-black text-gray-900">Nearby services</h1>
        <p className="mt-2 text-sm text-stone-600">Sign in to book a barber, laundry, car wash and more near you.</p>
        <Link to="/login" className="inline-flex mt-6 px-5 py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
      <div className="flex items-center gap-2">
        <Link to="/neighbour" aria-label="Back to My Neighbour" className="p-2 -ml-2 rounded-full hover:bg-stone-100"><ArrowLeft className="w-5 h-5" /></Link>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-gray-900">Nearby services</h1>
          <p className="text-xs text-stone-500">Book a time, pay in the app, and show your code when it is done.</p>
        </div>
      </div>
      <div className="mt-4 flex gap-1 p-1 rounded-2xl bg-stone-100" role="tablist" aria-label="Nearby services">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setParam({ tab: key === 'find' ? '' : key })} className={`flex-1 min-w-0 px-1 py-2 rounded-xl text-xs sm:text-sm font-bold truncate ${tab === key ? 'bg-white text-[#542813] shadow-sm' : 'text-stone-600'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === 'find' && <FindServices initialCategory={params.get('cat') === 'car_rental' ? 'car_rental' : ''} onOpen={(id) => setParam({ service: id })} onOpenVehicle={(id) => setParam({ vehicle: id })} onListCar={() => { setParam({ tab: 'mine', mine: 'cars', cat: '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} onAddService={() => { setParam({ tab: 'mine' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />}
        {tab === 'bookings' && <BookingsList onOpen={(id) => setParam({ booking: id })} />}
        {tab === 'mine' && (
          <>
            {/* My services and My cars (car rental): the same place a provider manages what they offer. */}
            <div className="flex gap-1.5 mb-3" role="tablist" aria-label="What I offer">
              {[['', 'Services'], ['cars', 'My cars']].map(([key, label]) => (
                <button key={key || 'services'} type="button" role="tab" data-testid={`mine-${key || 'services'}`} aria-selected={(params.get('mine') || '') === key} onClick={() => setParam({ mine: key })} className={`px-3 py-1.5 rounded-full text-xs font-bold ${(params.get('mine') || '') === key ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-700'}`}>{label}</button>
              ))}
            </div>
            {params.get('mine') === 'cars' ? <MyFleet /> : <MyServices />}
          </>
        )}
        {tab === 'earnings' && <Earnings />}
      </div>
      {serviceId && <ServiceSheet id={serviceId} onClose={() => setParam({ service: '' })} onBooked={(id) => setParam({ service: '', booking: id })} />}
      {bookingId && <BookingSheet id={bookingId} onClose={() => setParam({ booking: '' })} />}
      {vehicleId && <VehicleSheet id={vehicleId} onClose={() => setParam({ vehicle: '' })} onBooked={(id) => setParam({ vehicle: '', booking: id })} />}
    </div>
  );
}

/* --------------------------------- find --------------------------------- */

function FindServices({ onOpen, onAddService, onOpenVehicle, onListCar, initialCategory = '' }) {
  const { coords, source } = useUserLocation();
  const [category, setCategory] = useState({ key: initialCategory, name: '' });
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => { setTerm(q.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [q]);
  const cats = useQuery({ queryKey: ['neighbour', 'service-categories'], queryFn: neighbourApi.serviceCategories, staleTime: 60000 });
  const here = source === 'gps' || source === 'manual' ? coords : null;
  const list = useQuery({
    enabled: category.key !== 'car_rental',
    queryKey: ['neighbour', 'services', category.key, category.name, term, page, here?.lat, here?.lng],
    queryFn: () => neighbourApi.services({
      category: category.key || undefined,
      category_name: category.key === 'other' ? category.name : undefined,
      q: term || undefined,
      lat: here?.lat,
      lng: here?.lng,
      page,
    }),
    placeholderData: (previous) => previous,
  });
  const pick = (next) => { setCategory(next); setPage(1); };
  const services = list.data?.services || [];
  const meta = list.data?.meta;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {(cats.data?.categories || []).map((c) => {
          const Icon = CATEGORY_ICON[c.key] || Wrench;
          const active = category.key === c.key;
          return (
            <button key={c.key} type="button" onClick={() => pick(active ? { key: '', name: '' } : { key: c.key, name: '' })} className={`flex flex-col items-center gap-1 p-2 sm:p-3 rounded-2xl border text-center ${active ? 'border-[#542813] bg-amber-50' : 'border-stone-200 bg-white hover:border-stone-300'}`}>
              <Icon className="w-5 h-5 text-[#8a5332]" />
              <span className="text-[11px] sm:text-xs font-bold text-gray-900 leading-tight">{c.name}</span>
            </button>
          );
        })}
        {/* Car rental: its own browse, booking and fleet (CAR_RENTAL.md), shown while KitchenLink has it on. */}
        {cats.data?.car_rental?.enabled && (
          <button type="button" data-testid="category-car-rental" onClick={() => pick(category.key === 'car_rental' ? { key: '', name: '' } : { key: 'car_rental', name: '' })} className={`flex flex-col items-center gap-1 p-2 sm:p-3 rounded-2xl border text-center ${category.key === 'car_rental' ? 'border-[#542813] bg-amber-50' : 'border-stone-200 bg-white hover:border-stone-300'}`}>
            <Car className="w-5 h-5 text-[#8a5332]" />
            <span className="text-[11px] sm:text-xs font-bold text-gray-900 leading-tight">Car rental</span>
          </button>
        )}
      </div>
      {category.key === 'car_rental' ? <CarRentalFind here={here} onOpen={onOpenVehicle} onListCar={onListCar} /> : (<>
      {(cats.data?.other_categories || []).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <span className="text-xs text-stone-500 self-center">Other services:</span>
          {cats.data.other_categories.map((c) => {
            const active = category.key === 'other' && category.name === c.name;
            return (
              <button key={c.name} type="button" onClick={() => pick(active ? { key: '', name: '' } : { key: 'other', name: c.name })} className={`px-3 py-1 rounded-full text-xs font-bold ${active ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-700'}`}>
                <span data-no-translate>{c.name}</span>
              </button>
            );
          })}
        </div>
      )}
      <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 bg-white focus-within:border-[#542813]">
        <Search className="w-4 h-4 text-stone-400" />
        <input value={q} onChange={(e) => setQ(e.target.value.slice(0, 60))} placeholder="Search services or places" aria-label="Search services or places" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
      </label>
      {!here && <p className="text-xs text-stone-500">Share your location (top of the page) to see the nearest first.</p>}
      <CurrencyPicker currencies={list.data?.currencies || cats.data?.settings?.currencies || []} />
      {list.isLoading ? (
        <p className="text-sm text-stone-400 py-6">Loading…</p>
      ) : list.error ? (
        <p className="text-sm text-red-600 py-6">{list.error.message}</p>
      ) : services.length === 0 ? (
        <div className="py-10 text-center">
          <p className="font-bold text-gray-900">No services here yet</p>
          <p className="text-sm text-stone-500 mt-1">Do you offer one? Add it in My services.</p>
        </div>
      ) : (
        <>
          <ul className="grid sm:grid-cols-2 gap-3">
            {services.map((s) => <ServiceCard key={s.id} service={s} onOpen={() => onOpen(s.id)} />)}
          </ul>
          <div className="flex justify-between">
            {page > 1 ? <button type="button" onClick={() => setPage(page - 1)} className="text-xs font-bold text-[#542813]">Previous</button> : <span />}
            {meta && page * meta.limit < meta.total && <button type="button" onClick={() => setPage(page + 1)} className="text-xs font-bold text-[#542813]">More services</button>}
          </div>
        </>
      )}
      {/* Offer a service of your own: My services, where services are added. */}
      <button type="button" data-testid="find-add-service" onClick={onAddService} className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border-2 border-dashed border-[#d9b99b] bg-white text-sm font-bold text-[#542813] hover:bg-amber-50">
        <Plus className="w-4 h-4" /> Add another service
      </button>
      </>)}
    </div>
  );
}

function ServiceCard({ service: s, onOpen, children }) {
  const Icon = CATEGORY_ICON[s.category] || Wrench;
  return (
    <li className="rounded-2xl border border-stone-200 bg-white p-3 flex gap-3">
      {s.image_url ? (
        <img src={s.image_url} alt="" className="w-14 h-14 rounded-xl object-cover flex-shrink-0 bg-stone-100" loading="lazy" />
      ) : (
        <div className="w-14 h-14 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0"><Icon className="w-5 h-5 text-[#8a5332]" /></div>
      )}
      <div className="flex-1 min-w-0">
        <button type="button" onClick={onOpen} className="text-left w-full">
          <p className="font-bold text-gray-900 truncate" data-no-translate>{s.name}</p>
          <p className="text-xs text-stone-500 truncate"><span data-no-translate={s.category === 'other' ? '' : undefined}>{s.category_label}</span>{s.provider ? <> · <span data-no-translate>{s.provider.display_name}</span></> : null}</p>
          <p className="mt-1 text-xs text-stone-600 flex flex-wrap gap-x-3 gap-y-0.5">
            <span className="font-bold text-[#542813]">{s.regular_price_label && <s className="mr-1 font-semibold text-stone-400">{s.regular_price_label}</s>}{s.price_label || rwf(s.price_rwf)}</span>
            {s.discount_active && <span className="rounded-full bg-emerald-50 px-1.5 font-bold text-emerald-700" data-no-translate={s.discount_label && !/off$/.test(s.discount_label) ? '' : undefined}>{s.discount_label}</span>}
            <Equivalent of={s.price_equivalents} className="font-semibold text-stone-500" />
            <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{durationText(s.duration_minutes)}</span>
            <span className="inline-flex items-center gap-1 min-w-0"><MapPin className="w-3 h-3 flex-shrink-0" /><span className="truncate" data-no-translate>{s.location.label}</span>{s.distance_km != null && <span>· {s.distance_km} km</span>}</span>
          </p>
        </button>
        {children}
      </div>
    </li>
  );
}

/** Rwanda dates from today, `days` long. */
const nextDates = (days) => {
  const out = [];
  const start = Date.now();
  for (let i = 0; i < days; i += 1) out.push(rwandaParts(new Date(start + i * 86400000).toISOString()));
  return out;
};

/** Waits `ms` after the last change before using a value (the live price). */
function useSettled(value, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

function ServiceSheet({ id, onClose, onBooked }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: ['neighbour', 'service', id], queryFn: () => neighbourApi.service(id) });
  const service = detail.data?.service;
  const policy = detail.data?.policy;
  const team = detail.data?.team || [];
  const settings = detail.data?.settings || {};
  const quotation = service?.pricing?.model === 'QUOTATION';
  const dates = useMemo(() => nextDates(policy?.booking_days_ahead || 14), [policy?.booking_days_ahead]);
  const openDays = new Set((service?.hours || []).map((h) => h.day));
  const [date, setDate] = useState('');
  const firstOpen = dates.find((d) => openDays.has(d.day))?.date || dates[0]?.date;
  const day = date || firstOpen;
  const [selection, setSelection] = useState({});
  const [more, setMore] = useState([]); // other services of the same provider: [{ service, selection }]
  const [member, setMember] = useState('');
  const body = useMemo(() => ({ selection, more_services: more.map((m) => ({ service_id: m.service.id, selection: m.selection })) }), [selection, more]);
  const settledBody = useSettled(JSON.stringify(body));
  const price = useQuery({
    queryKey: ['neighbour', 'service-price', id, settledBody],
    queryFn: () => neighbourApi.priceService(id, JSON.parse(settledBody)),
    enabled: Boolean(service && !service.is_mine && !quotation),
    placeholderData: (previous) => previous,
  });
  // No times from a stale length: when the preview fails, wait for a good one. A quotation asks for the service's own length.
  const minutes = quotation ? service?.duration_minutes : price.isError ? null : price.data?.duration_minutes || service?.duration_minutes;
  const slots = useQuery({
    queryKey: ['neighbour', 'service-slots', id, day, minutes, member],
    queryFn: () => neighbourApi.serviceSlots(id, day, { duration_minutes: minutes, team_member_id: member || undefined }),
    enabled: Boolean(service && day && !service.is_mine && minutes),
    refetchInterval: 60000,
  });
  const providerMenu = useQuery({
    queryKey: ['neighbour', 'provider-menu', service?.provider?.handle],
    queryFn: () => neighbourApi.providerServiceMenu(service.provider.handle),
    enabled: Boolean(service?.provider?.handle && !service.is_mine && settings.multi_service !== false && !quotation),
    staleTime: 60000,
  });
  const others = (providerMenu.data?.sections || []).flatMap((x) => x.services).filter((x) => x.id !== id && x.pricing?.model !== 'QUOTATION' && !more.some((m) => m.service.id === x.id));
  const [adding, setAdding] = useState(false);
  const [slot, setSlot] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [note, setNote] = useState('');
  const [details, setDetails] = useState(false);
  const [error, setError] = useState('');
  // A change to what is chosen can change how long it takes: pick the time again.
  useEffect(() => { setSlot(''); }, [minutes, member]);
  const book = useMutation({
    mutationFn: () => neighbourApi.bookService(id, { ...body, starts_at: slot, phone, note: note || undefined, team_member_id: member || undefined }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['neighbour', 'bookings'] });
      onBooked(data.booking.id);
    },
    onError: (err) => {
      setError(err.message);
      if (err.code === 'SLOT_TAKEN') { setSlot(''); slots.refetch(); }
    },
  });
  const askQuote = useMutation({
    mutationFn: () => neighbourApi.requestQuote(id, { starts_at: slot, selection, note: note || undefined }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['neighbour', 'bookings'] });
      onBooked(data.booking.id);
    },
    onError: (err) => {
      setError(err.message);
      if (err.code === 'SLOT_TAKEN') { setSlot(''); slots.refetch(); }
    },
  });
  const message = useMutation({
    mutationFn: () => neighbourApi.open(service.provider.handle),
    onSuccess: (data) => navigate(`/neighbour?c=${data.conversation.id}`),
    onError: (err) => setError(err.message),
  });
  const ready = price.data?.ready && !price.isFetching;
  const times = service && (
    <>
      <div>
        <p className="text-xs font-bold text-stone-700 mb-1.5">Choose a day</p>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {dates.map((d) => {
            const open = openDays.has(d.day);
            const [, m, dd] = d.date.split('-');
            return (
              <button key={d.date} type="button" disabled={!open} onClick={() => { setDate(d.date); setSlot(''); }} className={`flex-shrink-0 w-14 py-1.5 rounded-xl text-center text-xs font-bold border ${day === d.date ? 'bg-[#542813] text-white border-[#542813]' : open ? 'bg-white border-stone-200 text-gray-900' : 'bg-stone-50 border-stone-100 text-stone-300'}`}>
                <span className="block">{DAY_NAMES[d.day]}</span>
                <span className="block">{Number(dd)}/{Number(m)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="text-xs font-bold text-stone-700 mb-1.5">{quotation ? 'When would you like it?' : 'Choose a time'}</p>
        {!minutes ? <p className="text-xs text-stone-500">The times show once the price is worked out.</p> : slots.isLoading ? <p className="text-xs text-stone-400">Loading…</p> : slots.error ? <p className="text-xs text-red-600">{slots.error.message}</p> : (slots.data?.slots || []).length === 0 ? (
          <p className="text-xs text-stone-500">No free times this day. Try another day.</p>
        ) : (
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
            {slots.data.slots.map((s) => (
              <button key={s.starts_at} type="button" onClick={() => setSlot(s.starts_at)} className={`py-2 rounded-xl text-xs font-bold border ${slot === s.starts_at ? 'bg-[#542813] text-white border-[#542813]' : 'bg-white border-stone-200 text-gray-900'}`}>{s.time}</button>
            ))}
          </div>
        )}
      </div>
    </>
  );
  return (
    <Sheet title={service?.name || 'Service'} onClose={onClose}>
      {detail.isLoading ? <p className="text-sm text-stone-400">Loading…</p> : detail.error ? <p className="text-sm text-red-600">{detail.error.message}</p> : (
        <div className="space-y-4">
          {service.image_url && <img src={service.image_url} alt="" className="w-full max-h-56 object-cover rounded-2xl bg-stone-100" />}
          <div className="text-sm text-stone-700 space-y-1">
            <p className="text-xs text-stone-500">{service.category_label}{service.provider ? <> · <span data-no-translate>{service.provider.display_name}</span></> : null}</p>
            <p className="text-lg font-black text-[#542813]">{service.regular_price_label && <s className="mr-1.5 text-sm font-semibold text-stone-400">{service.regular_price_label}</s>}{service.price_label || rwf(service.price_rwf)} <span className="text-xs font-semibold text-stone-500">· {durationText(service.duration_minutes)}</span></p>
            <Equivalent of={service.price_equivalents} className="block text-xs font-semibold text-stone-500" />
            {service.discount_active && <p className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700" data-no-translate={service.discount_label && !/off$/.test(service.discount_label) ? '' : undefined}>{service.discount_label}</p>}
            <CurrencyPicker currencies={settings.currencies || []} />
            <p className="flex items-start gap-1.5"><MapPin className="w-4 h-4 mt-0.5 flex-shrink-0 text-stone-400" /><span data-no-translate>{service.location.label}</span></p>
            <p className="flex items-start gap-1.5"><Clock className="w-4 h-4 mt-0.5 flex-shrink-0 text-stone-400" /><span>{hoursText(service.hours)}</span></p>
            {service.description && <p className="text-stone-600" data-no-translate>{service.description}</p>}
          </div>
          {service.provider?.handle && !service.is_mine && (
            <button type="button" onClick={() => message.mutate()} disabled={message.isPending} className={btnSoft}><MessageCircle className="w-4 h-4" /> Message the provider</button>
          )}
          {service.is_mine ? (
            <p className="text-sm text-stone-500">This is your service. People book it here.</p>
          ) : quotation ? (
            <div className="space-y-4">
              <ServiceChoices service={service} value={selection} onChange={setSelection} />
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">This service is priced by quotation. Answer the questions, choose when you would like it and ask for a price. You pay only if you accept it.</p>
              {times}
              <label className="block">
                <span className="text-xs font-bold text-stone-700">Anything else the provider should know (optional)</span>
                <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2} className={`${inputClass} mt-1`} />
              </label>
              {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
              <button type="button" disabled={!slot || askQuote.isPending} onClick={() => { setError(''); askQuote.mutate(); }} className={`${btnPrimary} w-full`}>
                {askQuote.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />} Ask for a quotation
              </button>
            </div>
          ) : (
            <>
              <ServiceChoices service={service} value={selection} onChange={setSelection} />
              {more.map((m, i) => (
                <div key={m.service.id} className="rounded-2xl border border-stone-200 p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-gray-900" data-no-translate>{m.service.name}</p>
                    <button type="button" onClick={() => setMore(more.filter((_, j) => j !== i))} className="text-xs font-bold text-red-600">Remove</button>
                  </div>
                  <ServiceChoices service={m.service} value={m.selection} onChange={(sel) => setMore(more.map((x, j) => (j === i ? { ...x, selection: sel } : x)))} />
                </div>
              ))}
              {others.length > 0 && more.length < 4 && (
                <div>
                  <button type="button" onClick={() => setAdding(!adding)} className="text-xs font-bold text-[#542813]">{adding ? 'Close' : '+ Add another service from this provider'}</button>
                  {adding && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {others.map((o) => (
                        <button key={o.id} type="button" onClick={() => { setMore([...more, { service: o, selection: {} }]); setAdding(false); }} className="px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-left">
                          <span className="block" data-no-translate>{o.name}</span>
                          <span className="block font-semibold text-stone-500">{o.price_label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {team.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-stone-700 mb-1.5">Who would you like?</p>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup">
                    {[{ id: '', name: 'Anyone' }, ...team].map((t) => (
                      <button key={t.id || 'any'} type="button" role="radio" aria-checked={member === t.id} onClick={() => setMember(t.id)} className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${member === t.id ? 'bg-[#542813] text-white border-[#542813]' : 'bg-white border-stone-200 text-gray-900'}`}>
                        {t.id ? <span data-no-translate>{t.name}</span> : t.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {times}
              <PriceSummary price={price.data} loading={price.isFetching} />
              {price.isError && <p className="text-xs font-semibold text-red-600">{price.error.message}</p>}
              <label className="block">
                <span className="text-xs font-bold text-stone-700">Mobile money number to pay with</span>
                <input value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} inputMode="tel" placeholder="07..." className={`${inputClass} mt-1`} />
              </label>
              <button type="button" onClick={() => setDetails(!details)} className="text-xs font-bold text-[#542813]">{details ? 'Fewer details' : 'More details'}</button>
              {details && (
                <label className="block">
                  <span className="text-xs font-bold text-stone-700">Note for the provider (optional)</span>
                  <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2} className={`${inputClass} mt-1`} />
                </label>
              )}
              {policy && (
                <p className="text-[11px] text-stone-500">Free to cancel until {policy.free_cancel_minutes} minutes before. Later, {policy.late_cancel_fee_percent}% goes to the provider.</p>
              )}
              {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
              <button type="button" disabled={!slot || !phone || !ready || book.isPending} onClick={() => { setError(''); book.mutate(); }} className={`${btnPrimary} w-full`}>
                {book.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarCheck className="w-4 h-4" />} <span>{price.data?.ready ? `Book and pay ${rwf(price.data.total_rwf)}` : 'Book and pay'}</span>
              </button>
              {price.data?.ready && <Equivalent of={price.data.total_equivalents} className="block text-center text-[11px] font-semibold text-stone-500" />}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 sm:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <h2 className="text-lg font-black text-gray-900 min-w-0 break-words" data-no-translate>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-full hover:bg-stone-100 flex-shrink-0"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------- bookings ------------------------------- */

function BookingsList({ onOpen }) {
  const [as, setAs] = useState('customer');
  const [when, setWhen] = useState('upcoming');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['neighbour', 'bookings', as, when, page],
    queryFn: () => neighbourApi.bookings({ as, when, page }),
    refetchInterval: 30000,
    placeholderData: (previous) => previous,
  });
  const bookings = list.data?.bookings || [];
  const meta = list.data?.meta;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {[['customer', 'I booked'], ['provider', 'Booked with me']].map(([key, label]) => (
          <button key={key} type="button" onClick={() => { setAs(key); setPage(1); }} className={`px-3 py-1.5 rounded-full text-xs font-bold ${as === key ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-700'}`}>{label}</button>
        ))}
        <span className="w-px bg-stone-200 mx-1" />
        {[['upcoming', 'Upcoming'], ['past', 'Past']].map(([key, label]) => (
          <button key={key} type="button" onClick={() => { setWhen(key); setPage(1); }} className={`px-3 py-1.5 rounded-full text-xs font-bold ${when === key ? 'bg-amber-100 text-[#542813]' : 'bg-stone-100 text-stone-700'}`}>{label}</button>
        ))}
      </div>
      {list.isLoading ? <p className="text-sm text-stone-400">Loading…</p> : list.error ? <p className="text-sm text-red-600">{list.error.message}</p> : bookings.length === 0 ? (
        <p className="py-10 text-center text-sm text-stone-500">{as === 'customer' ? 'No bookings yet. Find a service to book.' : 'Nobody has booked your services yet.'}</p>
      ) : (
        <ul className="space-y-2">
          {bookings.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b.id)} className="w-full text-left rounded-2xl border border-stone-200 bg-white p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-900 truncate"><span data-no-translate>{b.service.name}</span> <span className="text-xs text-stone-400 font-semibold">{b.reference}</span></p>
                  <p className="text-xs text-stone-500 truncate">{whenText(b.starts_at)} · <span data-no-translate>{as === 'customer' ? b.provider?.display_name : b.customer?.display_name}</span></p>
                </div>
                <span className={`px-2 py-1 rounded-full text-[11px] font-bold flex-shrink-0 ${STATUS_STYLE[b.status]}`}>{STATUS_LABEL[b.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between">
        {page > 1 ? <button type="button" onClick={() => setPage(page - 1)} className="text-xs font-bold text-[#542813]">Previous</button> : <span />}
        {meta && page * meta.limit < meta.total && <button type="button" onClick={() => setPage(page + 1)} className="text-xs font-bold text-[#542813]">More</button>}
      </div>
    </div>
  );
}

function BookingSheet({ id, onClose }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['neighbour', 'booking', id], queryFn: () => neighbourApi.booking(id), refetchInterval: 20000 });
  const b = query.data?.booking;
  const policy = query.data?.policy;
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const refresh = (data) => {
    if (data?.booking) queryClient.setQueryData(['neighbour', 'booking', id], (old) => ({ ...(old || {}), booking: data.booking }));
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'bookings'] });
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'service-earnings'] });
  };
  const onError = (err) => setError(err.message);
  // A mobile money prompt waiting on the phone: ask for its answer now and then.
  const waiting = b?.payment_status === 'pending' && b?.status === 'pending_payment' && b?.role === 'customer';
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => { neighbourApi.checkBookingPayment(id).then(refresh).catch(() => null); }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, id]);
  const pay = useMutation({ mutationFn: () => neighbourApi.payBooking(id, phone || undefined), onSuccess: refresh, onError });
  const cancel = useMutation({ mutationFn: () => neighbourApi.cancelBooking(id, reason || undefined), onSuccess: (data) => { setCancelling(false); refresh(data); }, onError });
  const complete = useMutation({ mutationFn: () => neighbourApi.completeBooking(id, b?.role === 'provider' ? code : undefined), onSuccess: refresh, onError });
  const message = useMutation({
    mutationFn: () => neighbourApi.open((b.role === 'customer' ? b.provider : b.customer).handle),
    onSuccess: (data) => navigate(`/neighbour?c=${data.conversation.id}`),
    onError,
  });
  const other = b ? (b.role === 'customer' ? b.provider : b.customer) : null;
  return (
    <Sheet title={b ? b.service.name : 'Booking'} onClose={onClose}>
      {query.isLoading ? <p className="text-sm text-stone-400">Loading…</p> : query.error ? <p className="text-sm text-red-600">{query.error.message}</p> : (
        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-stone-500">{b.reference}</span>
            <span className={`px-2 py-1 rounded-full text-[11px] font-bold ${STATUS_STYLE[b.status]}`}>{STATUS_LABEL[b.status]}</span>
          </div>
          {b.kind === 'rental' ? <RentalBooking booking={b} onChange={refresh} onError={onError} /> : (<>
          <div className="space-y-1 text-stone-700">
            <p className="flex items-center gap-1.5"><CalendarCheck className="w-4 h-4 text-stone-400" />{whenText(b.starts_at)} · {durationText(b.duration_minutes)}</p>
            <p className="flex items-start gap-1.5"><MapPin className="w-4 h-4 mt-0.5 text-stone-400 flex-shrink-0" /><span data-no-translate>{b.service.location_label}</span></p>
            <p>{b.role === 'customer' ? 'Provider' : 'Customer'}: <span className="font-bold" data-no-translate>{other?.display_name}</span></p>
            {b.team_member && <p>With: <span className="font-bold" data-no-translate>{b.team_member.name}</span></p>}
            {(b.items || []).length > 0 ? (
              <div className="rounded-xl bg-stone-50 p-2.5 space-y-1">
                {b.items.map((it, i) => {
                  const { lines, heading } = itemLines(it, b.items.length > 1);
                  return (
                  <div key={i}>
                    {(heading || (b.items.length === 1 && !lines.some((x) => x.kind === 'discount'))) && <p className="text-xs font-bold text-stone-700" data-no-translate>{it.name}</p>}
                    {lines.filter((l) => b.items.length > 1 || l.kind !== 'base' || l.quantity > 1 || lines.some((x) => x.kind === 'discount')).map((l) => (
                      l.kind === 'discount'
                        ? <p key={`${l.kind}-${l.id}`} className="flex justify-between gap-3 text-xs font-semibold text-emerald-700"><span data-no-translate={/^Discount( \d+%)?$/.test(l.name) ? undefined : ''}>{l.name}</span><span>{`− ${rwf(-l.amount_rwf)}`}</span></p>
                        : <p key={`${l.kind}-${l.id}`} className="flex justify-between gap-3 text-xs text-stone-600"><span data-no-translate>{l.name}{l.quantity > 1 ? ` × ${l.quantity}` : ''}</span><span>{rwf(l.amount_rwf)}</span></p>
                    ))}
                    {it.answers.map((a) => <p key={a.id} className="text-xs text-stone-500" data-no-translate>{a.label}: {a.value === true ? 'Yes' : a.value === false ? 'No' : String(a.value)}</p>)}
                  </div>
                  );
                })}
                <p className="flex justify-between gap-3 pt-1 border-t border-stone-200 font-bold"><span>{b.price_status === 'estimated' ? 'Estimated total' : 'Total'}</span><span className="text-right">{b.price_status === 'quote' ? 'By quotation' : rwf(b.price_rwf)}{b.price_status !== 'quote' && <Equivalent of={b.price_equivalents} className="block text-[11px] font-semibold text-stone-500" />}</span></p>
              </div>
            ) : (
              <p>Price: <span className="font-bold">{rwf(b.price_rwf)}</span> <Equivalent of={b.price_equivalents} className="text-[11px] font-semibold text-stone-500" /></p>
            )}
            {b.note && <p className="text-stone-500" data-no-translate>“{b.note}”</p>}
          </div>
          <QuoteBox booking={b} onDone={refresh} />
          <AdjustmentBox booking={b} onDone={refresh} />

          {b.role === 'customer' && b.status === 'confirmed' && b.confirmation_code && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3 text-center">
              <p className="text-xs text-emerald-800">Your code: show it to the provider when the service is done</p>
              <p className="text-3xl font-black tracking-[0.3em] text-emerald-900" data-no-translate>{b.confirmation_code}</p>
            </div>
          )}
          </>)}
          {b.kind === 'rental' && b.role !== 'customer' && <p className="text-xs text-stone-700">Customer: <span className="font-bold" data-no-translate>{other?.display_name}</span></p>}
          {b.kind === 'rental' && b.role === 'customer' && <p className="text-xs text-stone-700">Owner: <span className="font-bold" data-no-translate>{other?.display_name}</span></p>}
          {waiting && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Approve the payment on your phone. This page updates by itself.</p>
          )}
          {b.role === 'customer' && b.can_pay && (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs text-amber-900">Not paid yet. Pay to keep this time{b.expires_at ? ` (until ${rwandaParts(b.expires_at).time})` : ''}.</p>
              <input value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} inputMode="tel" placeholder="Mobile money number" className={inputClass} />
              <button type="button" onClick={() => { setError(''); pay.mutate(); }} disabled={pay.isPending} className={`${btnPrimary} w-full`}>Pay {rwf(b.price_rwf)}</button>
            </div>
          )}
          {b.refunded_rwf > 0 && <p className="text-xs text-stone-600">Refund: {rwf(b.refunded_rwf)} back to your mobile money{b.payment_status === 'refunded' ? ' (sent)' : ''}.</p>}
          {b.role === 'provider' && b.status === 'completed' && <p className="text-xs text-stone-600">You earned {rwf(b.provider_earning_rwf)} (platform fee {rwf(b.platform_fee_rwf)}).</p>}
          {b.status === 'cancelled' && <p className="text-xs text-stone-600">Cancelled by {b.cancelled_by === 'provider' ? 'the provider' : b.cancelled_by === 'customer' ? 'the customer' : 'KitchenLink'}{b.cancel_reason ? `: ${b.cancel_reason}` : ''}.</p>}

          {b.role === 'provider' && b.status === 'confirmed' && b.kind !== 'rental' && (
            <div className="space-y-2 rounded-2xl border border-stone-200 p-3">
              <p className="text-xs text-stone-600">When the job is done, enter the customer's 4-digit code to get paid.</p>
              <div className="flex gap-2">
                <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="Code" aria-label="Customer's code" className={`${inputClass} w-28`} />
                <button type="button" disabled={code.length !== 4 || complete.isPending || !b.can_complete} onClick={() => { setError(''); complete.mutate(); }} className={btnPrimary}><Check className="w-4 h-4" /> Done</button>
              </div>
              {!b.can_complete && b.complete_blocked && <p className="text-[11px] font-semibold text-amber-800">{b.complete_blocked}</p>}
            </div>
          )}
          {b.role === 'customer' && b.can_complete && (
            <button type="button" onClick={() => { if (window.confirm('Confirm the service is done? The provider will be paid.')) { setError(''); complete.mutate(); } }} disabled={complete.isPending} className={`${btnSoft} w-full`}><Check className="w-4 h-4" /> The service is done</button>
          )}
          {other?.handle && (
            <button type="button" onClick={() => message.mutate()} disabled={message.isPending} className={`${btnSoft} w-full`}><MessageCircle className="w-4 h-4" /> Message {b.role === 'customer' ? (b.kind === 'rental' ? 'the owner' : 'the provider') : 'the customer'}</button>
          )}
          {b.can_cancel && !cancelling && (
            <button type="button" onClick={() => setCancelling(true)} className="w-full text-xs font-bold text-red-600 py-1">{b.status === 'requested' && b.role === 'provider' ? 'Decline the request' : 'Cancel booking'}</button>
          )}
          {cancelling && (
            <div className="space-y-2 rounded-2xl border border-red-100 bg-red-50 p-3">
              <p className="text-xs text-red-800">
                {b.role === 'provider'
                  ? 'The customer gets all their money back.'
                  : b.cancellation_fee_rwf > 0
                    ? `It is less than ${policy?.free_cancel_minutes ?? 60} minutes before: ${rwf(b.cancellation_fee_rwf)} goes to the provider, the rest comes back to you.`
                    : 'Free to cancel now. Any money paid comes back to you.'}
              </p>
              <input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 300))} placeholder="Why? (optional)" className={inputClass} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setCancelling(false)} className={`${btnSoft} flex-1`}>Keep it</button>
                <button type="button" onClick={() => { setError(''); cancel.mutate(); }} disabled={cancel.isPending} className="flex-1 inline-flex items-center justify-center px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold">Cancel booking</button>
              </div>
            </div>
          )}
          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}

/** A quotation: waiting for the provider, the provider's price form, the price sent and the customer's answer. */
function QuoteBox({ booking: b, onDone }) {
  const { user } = useAuth();
  const q = b.quote;
  const [price, setPrice] = useState('');
  const [minutes, setMinutes] = useState(b.duration_minutes || 60);
  const [days, setDays] = useState(3);
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [error, setError] = useState('');
  const onError = (err) => setError(err.message);
  const send = useMutation({ mutationFn: () => neighbourApi.sendQuote(b.id, { price_rwf: Number(price), duration_minutes: Number(minutes), valid_days: Number(days), message: message || undefined }), onSuccess: (data) => { setError(''); onDone(data); }, onError });
  const accept = useMutation({ mutationFn: () => neighbourApi.acceptQuote(b.id, { phone: phone || undefined }), onSuccess: (data) => { setError(''); onDone(data); }, onError });
  if (!q) return null;
  const lengths = [...new Set([30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, Number(minutes)])].sort((x, y) => x - y);
  return (
    <div className="space-y-2">
      {b.status === 'quote_requested' && b.role === 'customer' && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">You asked for a price. The provider answers here, and you pay only if you accept it.</p>
      )}
      {b.can_quote && (
        <div className="space-y-2 rounded-2xl border border-stone-200 p-3">
          <p className="text-sm font-bold text-gray-900">{b.status === 'quoted' ? 'Change your price' : 'Send your price'}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="text-xs font-bold text-stone-700">Price (RWF)</span><input value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 7))} inputMode="numeric" className={`${inputClass} mt-1`} /></label>
            <label className="block"><span className="text-xs font-bold text-stone-700">How long it takes</span>
              <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={`${inputClass} mt-1`}>{lengths.map((m) => <option key={m} value={m}>{durationText(m)}</option>)}</select>
            </label>
          </div>
          <label className="block"><span className="text-xs font-bold text-stone-700">The customer can accept it for</span>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${inputClass} mt-1`}>{[1, 2, 3, 5, 7, 14].map((d) => <option key={d} value={d}>{d === 1 ? '1 day' : `${d} days`}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs font-bold text-stone-700">Message (optional)</span><textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 300))} rows={2} className={`${inputClass} mt-1`} /></label>
          <button type="button" disabled={!Number(price) || send.isPending} onClick={() => { setError(''); send.mutate(); }} className={`${btnPrimary} w-full`}>{send.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Send the price</button>
        </div>
      )}
      {q.price_rwf > 0 && (['quoted', 'expired'].includes(b.status) || (b.status === 'quote_requested' && b.role === 'provider')) && (
        <div className="space-y-2 rounded-2xl bg-stone-50 p-3">
          <p className="text-sm font-bold text-gray-900">{`Quotation: ${rwf(q.price_rwf)} · ${durationText(q.duration_minutes)}`}</p>
          {q.message && <p className="text-xs text-stone-600" data-no-translate>“{q.message}”</p>}
          {q.valid_until && <p className="text-xs text-stone-500">{`Valid until ${whenText(q.valid_until)}`}</p>}
          {b.can_accept_quote && (
            <>
              <input value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} inputMode="tel" placeholder="Mobile money number" className={inputClass} />
              <button type="button" disabled={accept.isPending} onClick={() => { setError(''); accept.mutate(); }} className={`${btnPrimary} w-full`}>{accept.isPending && <Loader2 className="w-4 h-4 animate-spin" />} {`Accept and pay ${rwf(q.price_rwf)}`}</button>
            </>
          )}
        </div>
      )}
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

const ADJUSTMENT_LABEL = { accepted: 'accepted', declined: 'declined', awaiting_payment: 'waiting for payment', closed: 'closed' };

/** A change of price after booking: the provider asks, the customer accepts (paying the difference, or getting it back) or keeps the old price. */
function AdjustmentBox({ booking: b, onDone }) {
  const { user } = useAuth();
  const pending = b.pending_adjustment;
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [error, setError] = useState('');
  const onError = (err) => setError(err.message);
  const propose = useMutation({ mutationFn: () => neighbourApi.proposeAdjustment(b.id, { price_rwf: Number(price), reason }), onSuccess: (data) => { setError(''); setOpen(false); onDone(data); }, onError });
  const answer = useMutation({ mutationFn: (decision) => neighbourApi.answerAdjustment(b.id, pending.id, { decision, phone: phone || undefined }), onSuccess: (data) => { setError(''); onDone(data); }, onError });
  const past = (b.adjustments || []).filter((a) => a.status !== 'pending' && a.status !== 'awaiting_payment');
  if (!pending && !past.length && !b.can_adjust) return null;
  const more = pending && pending.to_rwf > pending.from_rwf;
  return (
    <div className="space-y-2">
      {pending && (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-3">
          <p className="text-xs font-bold text-amber-900">
            {b.role === 'customer'
              ? `The provider asks to change the price from ${rwf(pending.from_rwf)} to ${rwf(pending.to_rwf)}.`
              : `You asked to change the price from ${rwf(pending.from_rwf)} to ${rwf(pending.to_rwf)}. Waiting for the customer.`}
          </p>
          {pending.reason && <p className="text-xs text-stone-600" data-no-translate>“{pending.reason}”</p>}
          {b.can_answer_adjustment && (
            <>
              {more && <input value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} inputMode="tel" placeholder="Mobile money number" className={inputClass} />}
              <div className="flex gap-2">
                <button type="button" disabled={answer.isPending} onClick={() => { setError(''); answer.mutate('decline'); }} className={`${btnSoft} flex-1`}>Keep the old price</button>
                <button type="button" disabled={answer.isPending} onClick={() => { setError(''); answer.mutate('accept'); }} className={`${btnPrimary} flex-1`}>
                  {more ? `Accept and pay ${rwf(pending.to_rwf - pending.from_rwf)}` : `Accept (${rwf(pending.from_rwf - pending.to_rwf)} back)`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {past.map((a) => <p key={a.id} className="text-xs text-stone-500">{`Price change ${rwf(a.from_rwf)} → ${rwf(a.to_rwf)}: ${ADJUSTMENT_LABEL[a.status] || a.status}`}</p>)}
      {b.can_adjust && !pending && !open && (
        <button type="button" onClick={() => setOpen(true)} className="text-xs font-bold text-[#542813]">Ask to change the price</button>
      )}
      {open && (
        <div className="space-y-2 rounded-2xl border border-stone-200 p-3">
          <p className="text-xs text-stone-600">The job turned out different? Ask the customer for a new price. Nothing changes until they accept.</p>
          <label className="block"><span className="text-xs font-bold text-stone-700">New price (RWF)</span><input value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 7))} inputMode="numeric" className={`${inputClass} mt-1`} /></label>
          <label className="block"><span className="text-xs font-bold text-stone-700">Why?</span><input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 300))} className={`${inputClass} mt-1`} /></label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className={`${btnSoft} flex-1`}>Cancel</button>
            <button type="button" disabled={!Number(price) || !reason.trim() || propose.isPending} onClick={() => { setError(''); propose.mutate(); }} className={`${btnPrimary} flex-1`}>Send</button>
          </div>
        </div>
      )}
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

/* ------------------------------ my services ------------------------------ */

function MyServices() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // null | { service } | { template } | { own: true }
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const menu = useQuery({ queryKey: ['neighbour', 'my-menu'], queryFn: neighbourApi.myServiceMenu });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'my-menu'] });
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'my-services'] });
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'services'] });
    queryClient.invalidateQueries({ queryKey: ['neighbour', 'service-categories'] });
  };
  const toggle = useMutation({ mutationFn: (s) => neighbourApi.updateService(s.id, { status: s.status === 'active' ? 'paused' : 'active' }), onSuccess: refresh, onError: (e) => setError(e.message) });
  const remove = useMutation({ mutationFn: (s) => neighbourApi.deleteService(s.id), onSuccess: refresh, onError: (e) => setError(e.message) });
  const team = menu.data?.menu?.team || [];
  const settings = menu.data?.settings || {};
  if (editing) {
    return <ServiceForm service={editing.service} template={editing.template} templates={editing.templates} categoryName={editing.categoryName} team={team} settings={settings} onDone={() => { setEditing(null); refresh(); }} onCancel={() => setEditing(null)} />;
  }
  if (picking) {
    return (
      <TemplatePicker
        onPick={(template) => { setPicking(false); setEditing({ template }); }}
        onPickMany={(templates, categoryName) => { setPicking(false); setEditing({ templates, categoryName }); }}
        onCancel={() => setPicking(false)}
      />
    );
  }
  const services = menu.data?.services || [];
  const statusChip = (s) => {
    if (s.review?.status === 'paused') return <span className="px-2 py-1 rounded-full bg-red-50 text-[11px] font-bold text-red-700">{s.review.note ? `Paused by KitchenLink: ${s.review.note}` : 'Paused by KitchenLink'}</span>;
    if (s.status === 'draft') return <span className="px-2 py-1 rounded-full bg-amber-50 text-[11px] font-bold text-amber-800">Draft</span>;
    if (s.status !== 'active') return <span className="px-2 py-1 rounded-full bg-stone-100 text-[11px] font-bold text-stone-600">Paused</span>;
    return null;
  };
  // A saved discount that is not running now: why (the server decides when it runs).
  const discountChip = (s) => {
    if (!s.discount || s.discount_active) return null;
    const today = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
    const text = s.discount.starts_on && s.discount.starts_on > today ? `Discount from ${s.discount.starts_on.split('-').reverse().join('/')}`
      : s.discount.ends_on && s.discount.ends_on < today ? 'Discount ended' : 'Discount paused by KitchenLink';
    return <span className="px-2 py-1 rounded-full bg-stone-100 text-[11px] font-bold text-stone-600">{text}</span>;
  };
  return (
    <div className="space-y-4">
      {menu.data && <MenuSettings menu={menu.data.menu} settings={settings} onSaved={refresh} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600">Your services, with your own prices.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setPicking(true)} className={btnPrimary}><Plus className="w-4 h-4" /> Add from the list</button>
          {settings.custom_services !== false && <button type="button" onClick={() => setEditing({})} className={btnSoft}><Plus className="w-4 h-4" /> Add your own</button>}
        </div>
      </div>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      {menu.isLoading ? <p className="text-sm text-stone-400">Loading…</p> : menu.error ? <p className="text-sm text-red-600">{menu.error.message}</p> : services.length === 0 ? (
        <p className="py-10 text-center text-sm text-stone-500">You have not added a service yet. Start from the list: prices and choices are ready for you to change.</p>
      ) : (
        <ul className="grid sm:grid-cols-2 gap-3">
          {services.map((s) => (
            <ServiceCard key={s.id} service={s} onOpen={() => setEditing({ service: s })}>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {statusChip(s)}
                {discountChip(s)}
                <button type="button" onClick={() => setEditing({ service: s })} className={btnSoft}><Pencil className="w-3.5 h-3.5" /> Edit</button>
                {s.review?.status !== 'paused' && (
                  <button type="button" onClick={() => toggle.mutate(s)} disabled={toggle.isPending} className={btnSoft}>{s.status === 'active' ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> {s.status === 'draft' ? 'Publish' : 'Turn on'}</>}</button>
                )}
                <button type="button" onClick={() => { if (window.confirm('Remove this service? Bookings already made stay.')) remove.mutate(s); }} disabled={remove.isPending} className={`${btnSoft} text-red-600`}><Trash2 className="w-3.5 h-3.5" /> Remove</button>
              </div>
            </ServiceCard>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The menu as a whole: on or off, its name, the break kept after each booking, and the team. */
function MenuSettings({ menu, settings, onSaved }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(menu.title || '');
  const [buffer, setBuffer] = useState(menu.buffer_minutes || 0);
  const [team, setTeam] = useState(menu.team || []);
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: (patch) => neighbourApi.updateServiceMenu(patch),
    onSuccess: (data) => { setTeam(data.menu.team); setError(''); onSaved(); },
    onError: (e) => setError(e.message),
  });
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-gray-900 truncate">{menu.title || 'My service menu'}</p>
          <p className="text-xs text-stone-500">{menu.published ? 'Customers can see and book your services.' : 'Hidden: customers cannot see your services.'}</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold">
          <input type="checkbox" checked={menu.published} onChange={(e) => save.mutate({ published: e.target.checked })} className="accent-[#542813] w-4 h-4" />
          {menu.published ? 'On' : 'Off'}
        </label>
      </div>
      <button type="button" onClick={() => setOpen(!open)} className="text-xs font-bold text-[#542813]">{open ? 'Close' : 'Name, break between bookings and team'}</button>
      {open && (
        <div className="space-y-3">
          <label className="block">
            <span className="text-xs font-bold text-stone-700">Business name (optional)</span>
            <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 60))} placeholder="e.g. Kimironko Cuts" className={`${inputClass} mt-1`} />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-stone-700">Break after each booking</span>
            <select value={buffer} onChange={(e) => setBuffer(Number(e.target.value))} className={`${inputClass} mt-1`}>
              {[0, 5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m ? durationText(m) : 'No break'}</option>)}
            </select>
          </label>
          {settings.teams !== false && (
            <div>
              <p className="text-xs font-bold text-stone-700">Team (optional)</p>
              <p className="text-[11px] text-stone-500">With a team, customers can choose who serves them and two people can be booked at the same time.</p>
              <div className="mt-1.5 space-y-1.5">
                {team.map((t, i) => (
                  <div key={t.id || i} className="flex gap-2 items-center">
                    <input value={t.name} aria-label="Team member" onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, name: e.target.value.slice(0, 40) } : x)))} className={inputClass} />
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={t.active !== false} onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} className="accent-[#542813]" /> Working</label>
                    <button type="button" aria-label="Remove from the team" onClick={() => setTeam(team.filter((_, j) => j !== i))} className="p-1.5 text-red-600"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => setTeam([...team, { name: '', active: true }])} className="text-xs font-bold text-[#542813]">+ Add someone</button>
              </div>
            </div>
          )}
          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ title, buffer_minutes: buffer, ...(settings.teams !== false ? { team: team.filter((t) => t.name.trim()) } : {}) })}
            className={btnPrimary}
          >
            {save.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Save
          </button>
        </div>
      )}
      {!open && error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

/**
 * The default services of each category, ready to be added and changed. Tick
 * one to add it, or several to offer them as one service whose types they are
 * (each with its own time and price).
 */
function TemplatePicker({ onPick, onPickMany, onCancel }) {
  const cats = useQuery({ queryKey: ['neighbour', 'service-categories'], queryFn: neighbourApi.serviceCategories, staleTime: 60000 });
  const [category, setCategory] = useState('');
  const [picked, setPicked] = useState([]);
  const key = category || cats.data?.categories?.[0]?.key || '';
  const categoryName = (cats.data?.categories || []).find((c) => c.key === key)?.name || '';
  const templates = useQuery({ queryKey: ['neighbour', 'service-templates', key], queryFn: () => neighbourApi.serviceTemplates(key), enabled: Boolean(key) });
  const list = templates.data?.templates || [];
  const chosen = list.filter((t) => picked.includes(t.id));
  const toggle = (id) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const add = () => (chosen.length === 1 ? onPick(chosen[0]) : onPickMany(chosen, categoryName));
  return (
    <div className="rounded-3xl border border-stone-200 bg-white p-4 space-y-3 max-w-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-black text-gray-900">Add from the list</h2>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1.5 rounded-full hover:bg-stone-100"><X className="w-5 h-5" /></button>
      </div>
      <p className="text-xs text-stone-500">Tick the services you offer. Several become one service, and customers choose between them.</p>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(cats.data?.categories || []).map((c) => (
          <button key={c.key} type="button" onClick={() => { setCategory(c.key); setPicked([]); }} className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold ${key === c.key ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-700'}`}>{c.name}</button>
        ))}
      </div>
      {templates.isLoading ? <p className="text-sm text-stone-400">Loading…</p> : templates.error ? <p className="text-sm text-red-600">{templates.error.message}</p> : (
        <ul className="grid sm:grid-cols-2 gap-2">
          {list.map((t) => {
            const on = picked.includes(t.id);
            return (
              <li key={t.id}>
                <button type="button" aria-pressed={on} onClick={() => toggle(t.id)} className={`w-full text-left rounded-2xl border p-3 flex gap-3 items-start ${on ? 'border-[#542813] bg-[#542813]/5' : 'border-stone-200 hover:border-[#542813]'}`}>
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-gray-900">{t.name}</span>
                    <span className="block text-xs text-stone-500">{MODEL_LABEL[t.pricing.model]} · {durationText(t.duration_minutes)}</span>
                    <span className="block mt-1 text-xs font-bold text-[#542813]">{t.price_label}</span>
                  </span>
                  <span className={`mt-0.5 w-5 h-5 flex-shrink-0 rounded-md border flex items-center justify-center ${on ? 'bg-[#542813] border-[#542813] text-white' : 'border-stone-300'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {chosen.length > 0 && (
        <div className="sticky bottom-2 flex items-center gap-2 rounded-2xl bg-white/95 border border-stone-200 p-2 shadow-sm">
          <button type="button" onClick={() => setPicked([])} className={`${btnSoft} px-4`}>Clear</button>
          <button type="button" onClick={add} className={`${btnPrimary} flex-1`}>
            {chosen.length === 1 ? `Add ${chosen[0].name}` : `Add ${chosen.length} as one service`}
          </button>
        </div>
      )}
    </div>
  );
}

const configOf = (x) => ({
  pricing: x?.pricing || { model: 'FIXED', price_rwf: x?.price_rwf || 0 },
  duration_minutes: x?.duration_minutes || 30,
  option_groups: x?.option_groups || [],
  add_ons: x?.add_ons || [],
  quantities: x?.quantities || [],
  requirements: x?.requirements || [],
});

/**
 * One service: from a template (`template`), an existing one (`service`) or
 * the provider's own. Name, price and place first; the rest under More details.
 */
function ServiceForm({ service, template, templates, categoryName: comboName = '', team = [], settings = {}, onDone, onCancel }) {
  const { t } = useLanguage();
  const cats = useQuery({ queryKey: ['neighbour', 'service-categories'], queryFn: neighbourApi.serviceCategories, staleTime: 60000 });
  const categories = cats.data?.categories || [];
  // Several services from the list, offered as one (their types): built like the server does.
  const combo = templates?.length > 1 ? combineTemplates(templates, comboName) : null;
  const fromList = template || combo;
  const start = service || template || combo;
  const [category, setCategory] = useState(service?.category || fromList?.category || 'barbershop');
  const [categoryName, setCategoryName] = useState(service?.category_name || '');
  const [name, setName] = useState(start?.name || '');
  const [config, setConfig] = useState(configOf(start));
  const [area, setArea] = useState('');
  const [address, setAddress] = useState(service?.location?.label || '');
  const [coords, setCoords] = useState(service?.location?.lat != null ? { lat: String(service.location.lat), lng: String(service.location.lng) } : { lat: '', lng: '' });
  const [description, setDescription] = useState(start?.description || '');
  const firstHours = service?.hours?.[0];
  const [days, setDays] = useState(new Set(service ? service.hours.map((h) => h.day) : [1, 2, 3, 4, 5, 6]));
  const [open, setOpen] = useState(firstHours?.open || '08:00');
  const [close, setClose] = useState(firstHours?.close || '18:00');
  const [who, setWho] = useState(new Set(service?.team_member_ids || []));
  const [photo, setPhoto] = useState(null); // a data URI to upload
  const [disc, setDisc] = useState(() => ({ kind: service?.discount?.kind || '', value: service?.discount?.value ? String(service.discount.value) : '', starts_on: service?.discount?.starts_on || '', ends_on: service?.discount?.ends_on || '', label: service?.discount?.label || '' }));
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const models = categories.find((c) => c.key === category)?.pricing_models;
  // The examples in the form are the category's (car wash: "e.g. Saloon car, SUV").
  const categoryWords = { ...FORM_WORDS_DEFAULT, ...((category === 'other' ? cats.data?.other_form_words : categories.find((c) => c.key === category)?.form_words) || {}) };
  // Services offered as one (several from the list): their types are services, not e.g. vehicle types.
  const words = config.pricing?.model === 'VARIANT' && config.option_groups?.[0]?.name === 'Service'
    ? { ...categoryWords, types: 'services', type_group: 'Service', type_name: categoryWords.service_name }
    : categoryWords;
  // The simple form (types, extras, time and price) unless the service is priced another way (per kg, package, quotation…).
  const simpleAllowed = !models?.length || (models.includes('FIXED') && models.includes('VARIANT'));
  const [advanced, setAdvanced] = useState(() => !isSimpleConfig(config));
  const showAdvanced = advanced || !simpleAllowed;
  const useSimple = () => {
    if (!isSimpleConfig(config) && !window.confirm(t('The simple form keeps the price, the types and the extras. The rest of this pricing is removed. Continue?'))) return;
    setConfig(toSimpleConfig(config, words));
    setAdvanced(false);
  };
  // A discount can be set unless the service is priced by quotation or KitchenLink switched discounts off (one already saved can still be removed).
  const canDiscount = config.pricing?.model !== 'QUOTATION' && (settings.discounts !== false || Boolean(service?.discount));
  const save = useMutation({
    mutationFn: (status) => {
      const label = [address.trim(), area.trim()].filter(Boolean).join(', ');
      const body = {
        name,
        ...configBody(config),
        description,
        hours: [...days].sort().map((day) => ({ day, open, close })),
        ...(team.length ? { team_member_ids: [...who] } : {}),
        ...(photo ? { image_base64: photo } : {}),
        ...(status ? { status } : {}),
      };
      // The discount: sent when set, or null to end one the service had. Never for a quotation.
      if (config.pricing?.model !== 'QUOTATION' && (disc.kind || service?.discount)) {
        body.discount = disc.kind ? { kind: disc.kind, value: Number(disc.value) || 0, starts_on: disc.starts_on || null, ends_on: disc.ends_on || null, label: disc.label } : null;
      }
      if (label) body.location = { label, lat: coords?.lat ? Number(coords.lat) : null, lng: coords?.lng ? Number(coords.lng) : null };
      if (template) return neighbourApi.addServiceTemplate({ template_id: template.id, ...body });
      if (combo) return neighbourApi.addServiceTemplate({ template_ids: templates.map((t) => t.id), ...body });
      const own = { ...body, category, category_name: category === 'other' ? categoryName : undefined };
      return service ? neighbourApi.updateService(service.id, own) : neighbourApi.createService(own);
    },
    onSuccess: onDone,
    onError: (err) => setError(err.message),
  });
  const toggleDay = (d) => setDays((prev) => {
    const next = new Set(prev);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    return next;
  });
  const pickPhoto = async (file) => {
    if (!file) return;
    try { setPhoto(await shrinkImage(file)); } catch (e) { setError(e.message || 'This photo could not be used.'); }
  };
  const isDraft = !service || service.status === 'draft';
  return (
    <form onSubmit={(e) => { e.preventDefault(); setError(''); save.mutate(isDraft ? 'active' : undefined); }} className="rounded-3xl border border-stone-200 bg-white p-4 space-y-3 max-w-xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-black text-gray-900">{service ? 'Edit service' : template ? `Add ${template.name}` : combo ? `Add ${templates.length} services as one` : 'Add your own service'}</h2>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1.5 rounded-full hover:bg-stone-100"><X className="w-5 h-5" /></button>
      </div>
      {!fromList && !service?.template_key && (
        <label className="block">
          <span className="text-xs font-bold text-stone-700">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputClass} mt-1`}>
            {categories.filter((c) => c.allow_custom !== false || c.key === category).map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
            <option value="other">Something else (add your own)</option>
          </select>
        </label>
      )}
      {category === 'other' && !fromList && (
        <label className="block">
          <span className="text-xs font-bold text-stone-700">Your category</span>
          <input value={categoryName} onChange={(e) => setCategoryName(e.target.value.slice(0, 40))} placeholder="e.g. Tailoring, Plumbing" className={`${inputClass} mt-1`} />
        </label>
      )}
      <label className="block">
        <span className="text-xs font-bold text-stone-700">Service name</span>
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} placeholder={words.service_name} className={`${inputClass} mt-1`} />
      </label>
      {showAdvanced ? (
        <>
          <ServiceConfigEditor value={config} onChange={setConfig} models={models} />
          {simpleAllowed && <button type="button" onClick={useSimple} className="text-xs font-bold text-[#542813]">Use the simple form</button>}
        </>
      ) : (
        <SimpleServiceEditor value={config} onChange={setConfig} words={words} />
      )}
      <div>
        <span className="text-xs font-bold text-stone-700">Where you offer it{fromList ? ' (empty: where your other services are)' : ''}</span>
        <div className="mt-1">
          <KitchenLocationFields
            area={area}
            address={address}
            coords={coords}
            onChange={(patch) => {
              if (patch.area !== undefined) setArea(patch.area.slice(0, 60));
              if (patch.address !== undefined) setAddress(patch.address.slice(0, 120));
              if (patch.coords !== undefined) setCoords(patch.coords);
            }}
            inputClass={() => inputClass}
            areaLabel="Area"
            addressLabel="Street or place"
            place="where you work"
            placeSpot="the exact spot"
            currentLocationHint="At your place of work now? Tap “Use where I am now”. Otherwise, type your area and street, or tap the map."
            simple
          />
        </div>
      </div>
      <button type="button" onClick={() => setMore(!more)} className="text-xs font-bold text-[#542813]">{more ? 'Fewer details' : 'More details'}</button>
      {more && (
        <div className="space-y-3">
          {!showAdvanced && (
            <button type="button" onClick={() => setAdvanced(true)} className="w-full text-left rounded-2xl border border-stone-200 px-3 py-2.5">
              <span className="block text-sm font-bold text-gray-900">Price it another way</span>
              <span className="block text-[11px] text-stone-500">Per kg or item, a package, a quotation, questions before booking, a minimum charge</span>
            </button>
          )}
          <label className="block">
            <span className="text-xs font-bold text-stone-700">Photo (optional)</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickPhoto(e.target.files?.[0])} className="block mt-1 text-xs" />
            {(photo || service?.image_url) && <img src={photo || service.image_url} alt="" className="mt-2 w-24 h-24 rounded-xl object-cover" />}
          </label>
          <div>
            <span className="text-xs font-bold text-stone-700">Days you work</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {DAY_NAMES.map((label, d) => (
                <button key={label} type="button" aria-pressed={days.has(d)} onClick={() => toggleDay(d)} className={`w-11 py-1.5 rounded-xl text-xs font-bold border ${days.has(d) ? 'bg-[#542813] text-white border-[#542813]' : 'bg-white border-stone-200 text-stone-600'}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="text-xs font-bold text-stone-700">Opens</span><input type="time" value={open} onChange={(e) => setOpen(e.target.value)} className={`${inputClass} mt-1`} /></label>
            <label className="block"><span className="text-xs font-bold text-stone-700">Closes</span><input type="time" value={close} onChange={(e) => setClose(e.target.value)} className={`${inputClass} mt-1`} /></label>
          </div>
          {team.length > 0 && (
            <div>
              <span className="text-xs font-bold text-stone-700">Who does it (none ticked: anyone on the team)</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {team.map((t) => (
                  <button key={t.id} type="button" aria-pressed={who.has(t.id)} onClick={() => setWho((prev) => { const next = new Set(prev); if (next.has(t.id)) next.delete(t.id); else next.add(t.id); return next; })} className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${who.has(t.id) ? 'bg-[#542813] text-white border-[#542813]' : 'bg-white border-stone-200 text-stone-600'}`}>
                    <span data-no-translate>{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="block">
            <span className="text-xs font-bold text-stone-700">Description (optional)</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 300))} rows={2} placeholder={words.description} className={`${inputClass} mt-1`} />
          </label>
          {canDiscount && (
            <div className="space-y-2">
              <label className="block">
                <span className="text-xs font-bold text-stone-700">Discount (optional)</span>
                <select value={disc.kind} onChange={(e) => setDisc({ ...disc, kind: e.target.value })} className={`${inputClass} mt-1`}>
                  <option value="">No discount</option>
                  {(settings.discounts !== false || disc.kind === 'percent') && <option value="percent">A percentage off</option>}
                  {(settings.discounts !== false || disc.kind === 'amount') && <option value="amount">An amount off (RWF)</option>}
                </select>
              </label>
              {disc.kind && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block"><span className="text-xs font-bold text-stone-700">{disc.kind === 'percent' ? 'Percent off' : 'RWF off'}</span><input value={disc.value} onChange={(e) => setDisc({ ...disc, value: e.target.value.replace(/\D/g, '').slice(0, 7) })} inputMode="numeric" placeholder={disc.kind === 'percent' ? '1-90' : 'e.g. 500'} className={`${inputClass} mt-1`} /></label>
                    <label className="block"><span className="text-xs font-bold text-stone-700">Shown to customers (optional)</span><input value={disc.label} onChange={(e) => setDisc({ ...disc, label: e.target.value.slice(0, 40) })} placeholder="e.g. Holiday price" className={`${inputClass} mt-1`} /></label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block"><span className="text-xs font-bold text-stone-700">From (optional)</span><input type="date" value={disc.starts_on} onChange={(e) => setDisc({ ...disc, starts_on: e.target.value })} className={`${inputClass} mt-1`} /></label>
                    <label className="block"><span className="text-xs font-bold text-stone-700">Until (optional)</span><input type="date" value={disc.ends_on} onChange={(e) => setDisc({ ...disc, ends_on: e.target.value })} className={`${inputClass} mt-1`} /></label>
                  </div>
                  <p className="text-[11px] text-stone-500">KitchenLink takes it off the price; customers see the old price crossed out. Bookings already made keep their price.</p>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {!more && <p className="text-[11px] text-stone-500">Open {hoursText([...days].map((day) => ({ day, open, close })))}. {canDiscount ? 'Photo, hours, who does it and a discount are under More details.' : 'Photo, hours and who does it are under More details.'}</p>}
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <div className="flex gap-2">
        {isDraft ? (
          <button type="button" disabled={save.isPending} onClick={() => { setError(''); save.mutate('draft'); }} className={`${btnSoft} flex-1`}>Save as draft</button>
        ) : (
          <button type="button" onClick={onCancel} className={`${btnSoft} flex-1`}>Cancel</button>
        )}
        <button type="submit" disabled={save.isPending} className={`${btnPrimary} flex-1`}>{save.isPending && <Loader2 className="w-4 h-4 animate-spin" />} {isDraft ? 'Publish' : 'Save'}</button>
      </div>
      {settings.custom_services === false && !fromList && !service && <p className="text-[11px] text-amber-800">Adding your own services is closed right now: add from the list.</p>}
    </form>
  );
}

/* -------------------------------- earnings -------------------------------- */

function Earnings() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['neighbour', 'service-earnings'], queryFn: neighbourApi.serviceEarnings });
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const payout = useMutation({
    mutationFn: () => neighbourApi.requestServicePayout(Number(amount), phone),
    onSuccess: () => {
      setDone('Asked. You get a notification when the money is sent.');
      setAmount('');
      queryClient.invalidateQueries({ queryKey: ['neighbour', 'service-earnings'] });
    },
    onError: (err) => setError(err.message),
  });
  if (query.isLoading) return <p className="text-sm text-stone-400">Loading…</p>;
  if (query.error) return <p className="text-sm text-red-600">{query.error.message}</p>;
  const e = query.data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4"><p className="text-xs text-stone-500">Balance</p><p className="text-2xl font-black text-[#542813]">{rwf(e.balance_rwf)}</p></div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4"><p className="text-xs text-stone-500">Earned in total</p><p className="text-2xl font-black text-gray-900">{rwf(e.total_earned_rwf)}</p></div>
      </div>
      <p className="text-xs text-stone-500">You get the price minus the {e.platform_fee_percent}% platform fee when a booking is done.</p>
      <form onSubmit={(ev) => { ev.preventDefault(); setError(''); setDone(''); payout.mutate(); }} className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2 max-w-md">
        <p className="font-bold text-gray-900 flex items-center gap-2"><Wallet className="w-4 h-4" /> Get paid</p>
        <input value={amount} onChange={(ev) => setAmount(ev.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder={`Amount (at least ${e.min_payout_rwf})`} aria-label="Amount" className={inputClass} />
        <input value={phone} onChange={(ev) => setPhone(ev.target.value.slice(0, 20))} inputMode="tel" placeholder="Mobile money number" aria-label="Mobile money number" className={inputClass} />
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
        {done && <p className="text-xs font-semibold text-emerald-700">{done}</p>}
        <button type="submit" disabled={!amount || !phone || payout.isPending} className={`${btnPrimary} w-full`}>Ask for payout</button>
      </form>
      {e.payouts.length > 0 && (
        <div>
          <p className="text-xs font-bold text-stone-700 mb-1.5">Payouts</p>
          <ul className="space-y-1.5">
            {e.payouts.map((p) => (
              <li key={p.id} className="rounded-xl bg-white border border-stone-200 px-3 py-2 text-xs flex justify-between gap-2">
                <span>{rwf(p.amount_rwf)} to {p.phone}{p.reference ? ` · ref ${p.reference}` : ''}{p.failure_reason ? ` · ${p.failure_reason}` : ''}</span>
                <span className="font-bold">{p.status === 'processing' ? 'Being sent' : p.status === 'completed' ? 'Sent' : 'Failed'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {e.bookings.length > 0 && (
        <div>
          <p className="text-xs font-bold text-stone-700 mb-1.5">Paid bookings</p>
          <ul className="space-y-1.5">
            {e.bookings.map((b) => (
              <li key={b.booking_id} className="rounded-xl bg-white border border-stone-200 px-3 py-2 text-xs flex justify-between gap-2">
                <span className="min-w-0 truncate"><span data-no-translate>{b.service_name}</span> · {b.reference}{b.status === 'cancelled' ? ' · late cancellation' : ''}</span>
                <span className="font-bold text-emerald-700 flex-shrink-0">+{rwf(b.provider_earning_rwf)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
