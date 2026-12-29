import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Car, Check, Flag, Fuel, Gauge, Loader2, MapPin, MessageCircle, Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { neighbourApi } from '../../api/neighbourApi';
import KitchenLocationFields from '../vendor-dashboard/KitchenLocationFields';
import { shrinkImage } from '../../utils/shrinkImage';

/**
 * MY NEIGHBOUR → NEARBY SERVICES → CAR RENTAL (the backend's CAR_RENTAL.md).
 * Customers browse cars, pick a period and options, read the owner's
 * agreement and book; owners keep their fleet, their agreement and record the
 * handover and the return. Every price, the availability and which buttons
 * show come from the server; rentals are bookings, so paying, cancelling and
 * messages are the bookings' own.
 */

const rwf = (n) => `RWF ${Number(n || 0).toLocaleString()}`;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const rwandaParts = (iso) => {
  const d = new Date(new Date(iso).getTime() + 2 * 3600000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16), day: d.getUTCDay() };
};
const whenText = (iso) => {
  const { date, time, day } = rwandaParts(iso);
  const [, m, d] = date.split('-');
  return `${DAY_NAMES[day]} ${Number(d)}/${Number(m)} at ${time}`;
};
/** A Rwanda date and time ("2027-01-05", "09:00") as an ISO instant. */
const fromRwanda = (date, time) => (date && time ? new Date(`${date}T${time}:00+02:00`).toISOString() : '');
const inputClass = 'w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813] bg-white';
const btnPrimary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold disabled:opacity-50';
const btnSoft = 'inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold hover:bg-stone-200 disabled:opacity-50';
const chip = (on) => `px-3 py-1.5 rounded-full text-xs font-bold ${on ? 'bg-[#542813] text-white' : 'bg-stone-100 text-stone-700'}`;

export const VEHICLE_STATUS = {
  available: ['Available', 'bg-emerald-50 text-emerald-800'],
  reserved: ['Reserved', 'bg-amber-50 text-amber-800'],
  rented: ['Rented', 'bg-sky-50 text-sky-800'],
  maintenance: ['In maintenance', 'bg-stone-100 text-stone-600'],
  inactive: ['Not offered', 'bg-stone-100 text-stone-500'],
};
const CATEGORIES = [['sedan', 'Sedan'], ['suv', 'SUV'], ['hatchback', 'Hatchback'], ['pickup', 'Pickup'], ['van', 'Van'], ['minibus', 'Minibus'], ['luxury', 'Luxury'], ['coupe', 'Coupe'], ['convertible', 'Convertible'], ['other', 'Other']];
const FUEL_LEVELS = [['empty', 'Empty'], ['quarter', '1/4'], ['half', '1/2'], ['three_quarters', '3/4'], ['full', 'Full']];
const fuelLabel = (key) => (FUEL_LEVELS.find(([k]) => k === key) || [key, key])[1];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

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

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-stone-700">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="block mt-0.5 text-[11px] text-stone-500">{hint}</span>}
    </label>
  );
}

function StatusBadge({ status }) {
  const [label, style] = VEHICLE_STATUS[status] || [status, 'bg-stone-100 text-stone-600'];
  return <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${style}`}>{label}</span>;
}

/** The car's facts in one line. */
const specs = (v) => [cap(v.transmission), cap(v.fuel), `${v.seats} seats`].join(' · ');

/* ---------------------------------- find ---------------------------------- */

export function CarRentalFind({ here, onOpen, onListCar }) {
  const [filters, setFilters] = useState({ category: '', transmission: '', driver: '', seats_min: '', price_max: '', q: '' });
  const [dates, setDates] = useState({ from: '', fromTime: '09:00', to: '', toTime: '09:00' });
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => { setTerm(filters.q.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [filters.q]);
  const pickup = fromRwanda(dates.from, dates.fromTime);
  const ret = fromRwanda(dates.to, dates.toTime);
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const list = useQuery({
    queryKey: ['neighbour', 'rental-vehicles', filters.category, filters.transmission, filters.driver, filters.seats_min, filters.price_max, term, pickup, ret, here?.lat, here?.lng, page],
    queryFn: () => neighbourApi.rentalVehicles({
      category: filters.category || undefined,
      transmission: filters.transmission || undefined,
      driver: filters.driver || undefined,
      seats_min: filters.seats_min || undefined,
      price_max: filters.price_max || undefined,
      q: term || undefined,
      pickup_at: pickup && ret ? pickup : undefined,
      return_at: pickup && ret ? ret : undefined,
      lat: here?.lat,
      lng: here?.lng,
      page,
    }),
    placeholderData: (previous) => previous,
  });
  const vehicles = list.data?.vehicles || [];
  const meta = list.data?.meta;
  return (
    <div className="space-y-3" data-testid="car-rental-find">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button type="button" onClick={() => set({ category: '' })} className={chip(!filters.category)}>All cars</button>
        {CATEGORIES.map(([key, label]) => <button key={key} type="button" onClick={() => set({ category: filters.category === key ? '' : key })} className={`${chip(filters.category === key)} flex-shrink-0`}>{label}</button>)}
      </div>
      <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 bg-white focus-within:border-[#542813]">
        <Search className="w-4 h-4 text-stone-400" />
        <input value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value.slice(0, 60) }))} placeholder="Search cars or places" aria-label="Search cars or places" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
      </label>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <select value={filters.transmission} onChange={(e) => set({ transmission: e.target.value })} className={inputClass} aria-label="Gearbox">
          <option value="">Any gearbox</option>
          <option value="automatic">Automatic</option>
          <option value="manual">Manual</option>
        </select>
        <select value={filters.driver} onChange={(e) => set({ driver: e.target.value })} className={inputClass} aria-label="Driver">
          <option value="">Self-drive or with a driver</option>
          <option value="self">Self-drive</option>
          <option value="chauffeur">With a driver</option>
        </select>
        <select value={filters.seats_min} onChange={(e) => set({ seats_min: e.target.value })} className={inputClass} aria-label="Seats">
          <option value="">Any seats</option>
          {[4, 5, 7, 9, 14].map((n) => <option key={n} value={n}>{`${n}+ seats`}</option>)}
        </select>
        <input value={filters.price_max} onChange={(e) => set({ price_max: e.target.value.replace(/\D/g, '').slice(0, 8) })} inputMode="numeric" placeholder="Max per day (RWF)" aria-label="Max per day (RWF)" className={inputClass} />
      </div>
      <div className="rounded-2xl bg-stone-50 p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
        <span className="sm:col-span-2 text-xs font-bold text-stone-700">Free between (optional)</span>
        <div className="flex gap-1">
          <input type="date" value={dates.from} onChange={(e) => { setDates((d) => ({ ...d, from: e.target.value })); setPage(1); }} aria-label="Pickup date" className={`${inputClass} min-w-0`} />
          <input type="time" step="1800" value={dates.fromTime} onChange={(e) => setDates((d) => ({ ...d, fromTime: e.target.value }))} aria-label="Pickup time" className={`${inputClass} w-24`} />
        </div>
        <div className="flex gap-1">
          <input type="date" value={dates.to} onChange={(e) => { setDates((d) => ({ ...d, to: e.target.value })); setPage(1); }} aria-label="Return date" className={`${inputClass} min-w-0`} />
          <input type="time" step="1800" value={dates.toTime} onChange={(e) => setDates((d) => ({ ...d, toTime: e.target.value }))} aria-label="Return time" className={`${inputClass} w-24`} />
        </div>
      </div>
      {list.isLoading ? <p className="text-sm text-stone-400 py-6">Loading…</p> : list.error ? <p className="text-sm text-red-600 py-6">{list.error.message}</p> : vehicles.length === 0 ? (
        <div className="py-10 text-center">
          <p className="font-bold text-gray-900">No cars here yet</p>
          <p className="text-sm text-stone-500 mt-1">Have a car to rent out? List it in My services → My cars.</p>
        </div>
      ) : (
        <>
          <ul className="grid sm:grid-cols-2 gap-3">
            {vehicles.map((v) => <VehicleCard key={v.id} vehicle={v} onOpen={() => onOpen(v.id)} />)}
          </ul>
          <div className="flex justify-between">
            {page > 1 ? <button type="button" onClick={() => setPage(page - 1)} className="text-xs font-bold text-[#542813]">Previous</button> : <span />}
            {meta && page * meta.limit < meta.total && <button type="button" onClick={() => setPage(page + 1)} className="text-xs font-bold text-[#542813]">More cars</button>}
          </div>
        </>
      )}
      <button type="button" data-testid="list-a-car" onClick={onListCar} className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border-2 border-dashed border-[#d9b99b] bg-white text-sm font-bold text-[#542813] hover:bg-amber-50">
        <Plus className="w-4 h-4" /> List a car
      </button>
    </div>
  );
}

function VehicleCard({ vehicle: v, onOpen, children }) {
  return (
    <li className="rounded-2xl border border-stone-200 bg-white overflow-hidden">
      <button type="button" onClick={onOpen} className="w-full text-left" data-testid={`vehicle-${v.id}`}>
        {v.image_url ? <img src={v.image_url} alt="" className="w-full h-36 object-cover bg-stone-100" loading="lazy" /> : <div className="w-full h-24 bg-amber-50 flex items-center justify-center"><Car className="w-8 h-8 text-[#8a5332]" /></div>}
        <div className="p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold text-gray-900 min-w-0 truncate" data-no-translate>{v.title}</p>
            <StatusBadge status={v.status} />
          </div>
          <p className="text-xs text-stone-500 truncate">{v.category_label} · {specs(v)}</p>
          <p className="mt-1 text-xs text-stone-600 flex flex-wrap gap-x-3 gap-y-0.5">
            <span className="font-bold text-[#542813]">{v.from_label}</span>
            {v.deposit_rwf > 0 && <span>{`Deposit ${rwf(v.deposit_rwf)}`}</span>}
            {v.location.label && <span className="inline-flex items-center gap-1 min-w-0"><MapPin className="w-3 h-3" /><span className="truncate" data-no-translate>{v.location.label}</span>{v.distance_km != null && <span>· {v.distance_km} km</span>}</span>}
          </p>
          <p className="mt-1 flex flex-wrap gap-1 text-[11px] font-semibold text-stone-600">
            {v.options.self_drive !== false && <span className="rounded-full bg-stone-100 px-2">Self-drive</span>}
            {v.options.chauffeur && <span className="rounded-full bg-stone-100 px-2">With a driver</span>}
            {v.options.delivery && <span className="rounded-full bg-stone-100 px-2">Delivered</span>}
            {v.instant_booking && <span className="rounded-full bg-emerald-50 text-emerald-700 px-2">Instant booking</span>}
          </p>
        </div>
      </button>
      {children}
    </li>
  );
}

/* --------------------------- vehicle and booking --------------------------- */

function useSettled(value, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function VehicleSheet({ id, onClose, onBooked }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['neighbour', 'rental-vehicle', id], queryFn: () => neighbourApi.rentalVehicle(id) });
  const v = query.data?.vehicle;
  const agreement = query.data?.agreement;
  const [photo, setPhoto] = useState(0);
  const tomorrow = rwandaParts(new Date(Date.now() + 86400000).toISOString()).date;
  const [form, setForm] = useState({ from: tomorrow, fromTime: '09:00', to: '', toTime: '09:00', driver: 'self', handover: 'pickup', address: '', insurance_id: '', extras: [], name: '', licence_number: '', licence_years: '', age: '', id_number: '', phone: '', note: '', accept: false });
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  useEffect(() => {
    if (!form.to && form.from) set({ to: rwandaParts(new Date(new Date(`${form.from}T00:00:00+02:00`).getTime() + 2 * 86400000).toISOString()).date });
  }, [form.from, form.to]);
  useEffect(() => {
    const required = v?.options?.insurance?.find((i) => i.required);
    if (required && !form.insurance_id) set({ insurance_id: required.id });
    if (v && v.options.self_drive === false && form.driver === 'self') set({ driver: 'chauffeur' });
    if (v && v.options.pickup === false && form.handover === 'pickup') set({ handover: v.options.delivery ? 'delivery' : 'airport' });
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const choice = {
    pickup_at: fromRwanda(form.from, form.fromTime),
    return_at: fromRwanda(form.to, form.toTime),
    driver: form.driver,
    handover: form.handover,
    insurance_id: form.insurance_id || undefined,
    extras: form.extras,
  };
  const settled = useSettled(JSON.stringify(choice));
  const price = useQuery({
    queryKey: ['neighbour', 'rental-price', id, settled],
    queryFn: () => neighbourApi.priceRental(id, JSON.parse(settled)),
    enabled: Boolean(v && !v.registration && choice.pickup_at && choice.return_at),
    placeholderData: (previous) => previous,
  });
  const book = useMutation({
    mutationFn: () => neighbourApi.bookRental(id, {
      ...choice,
      handover_address: form.handover === 'pickup' ? undefined : form.address,
      accept_agreement: form.accept,
      driver_details: { name: form.name, licence_number: form.licence_number, licence_years: form.licence_years === '' ? undefined : Number(form.licence_years), age: form.age === '' ? undefined : Number(form.age), id_number: form.id_number },
      phone: form.phone,
      note: form.note,
    }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['neighbour', 'bookings'] });
      onBooked(data.booking.id);
    },
    onError: (err) => setError(err.message),
  });
  const message = useMutation({
    mutationFn: () => neighbourApi.open(v.provider.handle),
    onSuccess: (data) => navigate(`/neighbour?c=${data.conversation.id}`),
    onError: (err) => setError(err.message),
  });
  if (!v) {
    return <Sheet title="Car" onClose={onClose}>{query.error ? <p className="text-sm text-red-600">{query.error.message}</p> : <p className="text-sm text-stone-400">Loading…</p>}</Sheet>;
  }
  const mine = Boolean(v.registration);
  const p = price.data?.price;
  const req = agreement?.requirements || {};
  const o = v.options;
  const t = v.tariff;
  const prices = [['hourly_rwf', 'Per hour'], ['daily_rwf', 'Per day'], ['weekly_rwf', 'Per week'], ['monthly_rwf', 'Per month (30 days)']].filter(([k]) => t[k]);
  return (
    <Sheet title={v.title} onClose={onClose}>
      <div className="space-y-4 text-sm" data-testid="vehicle-sheet">
        {v.images.length > 0 && (
          <div>
            <img src={v.images[Math.min(photo, v.images.length - 1)].url} alt="" className="w-full h-48 object-cover rounded-2xl bg-stone-100" />
            {v.images.length > 1 && (
              <div className="mt-1.5 flex gap-1.5 overflow-x-auto">
                {v.images.map((img, i) => <button key={img.id} type="button" onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1}`}><img src={img.url} alt="" className={`w-14 h-10 rounded-lg object-cover ${i === photo ? 'ring-2 ring-[#542813]' : ''}`} /></button>)}
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
          <StatusBadge status={v.status} />
          <span>{v.category_label}</span>
          <span className="inline-flex items-center gap-1"><Gauge className="w-3.5 h-3.5" />{cap(v.transmission)}</span>
          <span className="inline-flex items-center gap-1"><Fuel className="w-3.5 h-3.5" />{cap(v.fuel)}</span>
          <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" />{`${v.seats} seats`}</span>
        </div>
        {v.location.label && <p className="flex items-start gap-1.5 text-stone-700"><MapPin className="w-4 h-4 mt-0.5 text-stone-400" /><span data-no-translate>{v.location.label}</span></p>}
        {v.description && <p className="text-stone-600 whitespace-pre-line" data-no-translate>{v.description}</p>}
        {v.provider && <p className="text-stone-700">Owner: <span className="font-bold" data-no-translate>{v.provider.display_name}</span></p>}

        <div className="rounded-xl bg-stone-50 p-2.5 space-y-1">
          <p className="text-xs font-bold text-stone-700">Prices</p>
          {prices.map(([k, label]) => <p key={k} className="flex justify-between text-xs text-stone-600"><span>{label}</span><span className="font-bold">{rwf(t[k])}</span></p>)}
          {(t.custom || []).map((c) => <p key={c.id} className="flex justify-between text-xs text-stone-600"><span data-no-translate>{c.label} ({c.hours} h)</span><span className="font-bold">{rwf(c.price_rwf)}</span></p>)}
          {t.min_hours > 1 && <p className="text-[11px] text-stone-500">{`Shortest rental: ${t.min_hours} hours`}</p>}
          {(t.discounts || []).map((d) => <p key={d.min_days} className="text-[11px] font-semibold text-emerald-700">{`${d.percent}% off from ${d.min_days} days`}</p>)}
          {v.deposit_rwf > 0 && <p className="flex justify-between text-xs text-stone-600"><span>Refundable deposit</span><span className="font-bold">{rwf(v.deposit_rwf)}</span></p>}
          {o.mileage_km_per_day && <p className="text-[11px] text-stone-500">{`${o.mileage_km_per_day} km a day included${o.extra_km_rwf ? `, then ${rwf(o.extra_km_rwf)} per km` : ''}`}</p>}
        </div>

        {(query.data?.busy || []).length > 0 && (
          <div>
            <p className="text-xs font-bold text-stone-700">Already taken</p>
            <ul className="mt-1 space-y-0.5 text-[11px] text-stone-600">
              {query.data.busy.slice(0, 8).map((b, i) => <li key={i}>{`${whenText(b.from)} → ${whenText(b.to)}`}{b.reason === 'maintenance' ? ' · maintenance' : ''}</li>)}
            </ul>
          </div>
        )}

        {mine ? (
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">This is your car. Change it in My services → My cars.</p>
        ) : (
          <div className="space-y-3 border-t border-stone-100 pt-3">
            <p className="font-black text-gray-900">Book this car</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Field label="Pickup">
                <div className="flex gap-1"><input type="date" value={form.from} onChange={(e) => set({ from: e.target.value })} className={`${inputClass} min-w-0`} aria-label="Pickup date" /><input type="time" step="1800" value={form.fromTime} onChange={(e) => set({ fromTime: e.target.value })} className={`${inputClass} w-24`} aria-label="Pickup time" /></div>
              </Field>
              <Field label="Return">
                <div className="flex gap-1"><input type="date" value={form.to} onChange={(e) => set({ to: e.target.value })} className={`${inputClass} min-w-0`} aria-label="Return date" /><input type="time" step="1800" value={form.toTime} onChange={(e) => set({ toTime: e.target.value })} className={`${inputClass} w-24`} aria-label="Return time" /></div>
              </Field>
            </div>
            {o.self_drive !== false && o.chauffeur && (
              <div className="flex gap-1.5">
                <button type="button" onClick={() => set({ driver: 'self' })} className={chip(form.driver === 'self')}>I drive</button>
                <button type="button" onClick={() => set({ driver: 'chauffeur' })} className={chip(form.driver === 'chauffeur')}>{`With a driver (${rwf(o.chauffeur_rwf_per_day)} a day)`}</button>
              </div>
            )}
            {(o.delivery || o.airport) && (
              <div className="flex flex-wrap gap-1.5">
                {o.pickup !== false && <button type="button" onClick={() => set({ handover: 'pickup' })} className={chip(form.handover === 'pickup')}>I collect it</button>}
                {o.delivery && <button type="button" onClick={() => set({ handover: 'delivery' })} className={chip(form.handover === 'delivery')}>{`Bring it to me${o.delivery_rwf ? ` (${rwf(o.delivery_rwf)})` : ''}`}</button>}
                {o.airport && <button type="button" onClick={() => set({ handover: 'airport' })} className={chip(form.handover === 'airport')}>{`Airport${o.airport_rwf ? ` (${rwf(o.airport_rwf)})` : ''}`}</button>}
              </div>
            )}
            {form.handover !== 'pickup' && <input value={form.address} onChange={(e) => set({ address: e.target.value.slice(0, 200) })} placeholder={form.handover === 'airport' ? 'Flight number and arrival time' : 'Where should the car be brought?'} className={inputClass} />}
            {(o.insurance || []).length > 0 && (
              <Field label="Insurance">
                <select value={form.insurance_id} onChange={(e) => set({ insurance_id: e.target.value })} className={inputClass}>
                  {!o.insurance.some((i) => i.required) && <option value="">No extra insurance</option>}
                  {o.insurance.map((i) => <option key={i.id} value={i.id} data-no-translate>{`${i.name}${i.rwf_per_day ? ` · ${rwf(i.rwf_per_day)} a day` : ''}${i.required ? ' (required)' : ''}`}</option>)}
                </select>
              </Field>
            )}
            {(o.extras || []).length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-stone-700">Extras</p>
                {o.extras.map((x) => (
                  <label key={x.id} className="flex items-center gap-2 text-xs text-stone-700">
                    <input type="checkbox" checked={form.extras.includes(x.id)} onChange={(e) => set({ extras: e.target.checked ? [...form.extras, x.id] : form.extras.filter((y) => y !== x.id) })} />
                    <span data-no-translate>{x.name}</span><span className="text-stone-500">{`${rwf(x.price_rwf)}${x.per === 'day' ? ' a day' : ''}`}</span>
                  </label>
                ))}
              </div>
            )}

            <div className="rounded-xl bg-stone-50 p-2.5 space-y-1" data-testid="rental-price">
              {price.isFetching && !p ? <p className="text-xs text-stone-400">Working out the price…</p> : p ? (
                <>
                  {p.lines.map((l, i) => <p key={i} className={`flex justify-between gap-3 text-xs ${l.kind === 'discount' ? 'font-semibold text-emerald-700' : 'text-stone-600'}`}><span data-no-translate={l.kind === 'extra' ? '' : undefined}>{l.label}</span><span>{l.amount_rwf < 0 ? `− ${rwf(-l.amount_rwf)}` : rwf(l.amount_rwf)}</span></p>)}
                  {p.deposit_rwf > 0 && <p className="flex justify-between gap-3 text-xs text-stone-600"><span>Refundable deposit (comes back after the return)</span><span>{rwf(p.deposit_rwf)}</span></p>}
                  <p className="flex justify-between gap-3 pt-1 border-t border-stone-200 font-bold"><span>{v.instant_booking ? 'To pay now' : 'Total (paid once accepted)'}</span><span>{rwf(p.total_rwf)}</span></p>
                  {Object.values(p.errors || {}).map((m) => <p key={m} className="text-[11px] font-semibold text-red-600">{m}</p>)}
                </>
              ) : <p className="text-xs text-stone-500">Choose the dates to see the price.</p>}
              {price.data && !price.data.available && price.data.unavailable_reason && <p className="text-[11px] font-semibold text-red-600">{price.data.unavailable_reason}</p>}
            </div>

            {form.driver === 'self' && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-stone-700">The driver</p>
                <input value={form.name} onChange={(e) => set({ name: e.target.value.slice(0, 80) })} placeholder="Full name" aria-label="Driver's full name" className={inputClass} />
                <div className="grid grid-cols-2 gap-2">
                  {req.licence_required !== false && <input value={form.licence_number} onChange={(e) => set({ licence_number: e.target.value.slice(0, 40) })} placeholder="Licence number" aria-label="Licence number" className={inputClass} />}
                  {req.min_age && <input value={form.age} onChange={(e) => set({ age: e.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric" placeholder="Age" aria-label="Age" className={inputClass} />}
                  {req.licence_years_min > 0 && <input value={form.licence_years} onChange={(e) => set({ licence_years: e.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric" placeholder="Years with a licence" aria-label="Years with a licence" className={inputClass} />}
                </div>
              </div>
            )}
            {req.id_required && <input value={form.id_number} onChange={(e) => set({ id_number: e.target.value.slice(0, 40) })} placeholder="ID or passport number" aria-label="ID or passport number" className={inputClass} />}
            <input value={form.phone} onChange={(e) => set({ phone: e.target.value.slice(0, 20) })} inputMode="tel" placeholder="Mobile money number" aria-label="Mobile money number" className={inputClass} />

            <details className="rounded-xl border border-stone-200 p-2.5 text-xs text-stone-700" data-testid="rental-agreement">
              <summary className="font-bold cursor-pointer">Rental agreement</summary>
              <div className="mt-2 space-y-1">
                {agreement?.terms ? <p className="whitespace-pre-line" data-no-translate>{agreement.terms}</p> : <p className="text-stone-500">The owner has not written their own terms. KitchenLink's rules apply.</p>}
                {agreement?.fuel_policy && <p><b>Fuel:</b> <span data-no-translate>{agreement.fuel_policy}</span></p>}
                {agreement?.late_return && <p><b>Late return:</b> <span data-no-translate>{agreement.late_return}</span></p>}
                {req.min_age && <p>{`The driver must be at least ${req.min_age}.`}</p>}
                {req.licence_years_min > 0 && <p>{`A licence held for at least ${req.licence_years_min} years.`}</p>}
                {req.other && <p data-no-translate>{req.other}</p>}
                <p className="text-stone-500">Extra charges at the return come out of the deposit, and you can dispute them.</p>
              </div>
            </details>
            <label className="flex items-start gap-2 text-xs text-stone-700">
              <input type="checkbox" checked={form.accept} onChange={(e) => set({ accept: e.target.checked })} className="mt-0.5" data-testid="accept-agreement" />
              <span>I have read and accept the rental agreement.</span>
            </label>
            <p className="text-[11px] text-stone-500">{v.instant_booking ? 'Booked as soon as you pay.' : 'The owner accepts your request first (within 24 hours), then you pay.'}</p>
            <button type="button" data-testid="book-car" disabled={book.isPending || !form.accept || !price.data?.available} onClick={() => { setError(''); book.mutate(); }} className={`${btnPrimary} w-full`}>
              {book.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {v.instant_booking ? `Book and pay${p ? ` ${rwf(p.total_rwf)}` : ''}` : 'Send the request'}
            </button>
            <div className="flex gap-2">
              {v.provider?.handle && <button type="button" onClick={() => message.mutate()} className={`${btnSoft} flex-1`}><MessageCircle className="w-4 h-4" /> Message the owner</button>}
              <button type="button" onClick={() => setReporting(!reporting)} className={btnSoft}><Flag className="w-4 h-4" /> Report</button>
            </div>
            {reporting && <ReportVehicle vehicle={v} onDone={() => setReporting(false)} />}
          </div>
        )}
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

function ReportVehicle({ vehicle, onDone }) {
  const [reason, setReason] = useState('scam');
  const [details, setDetails] = useState('');
  const send = useMutation({ mutationFn: () => neighbourApi.report({ handle: vehicle.provider.handle, vehicle_id: vehicle.id, reason, details }), onSuccess: onDone });
  return (
    <div className="space-y-2 rounded-xl border border-red-100 bg-red-50 p-2.5">
      <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} aria-label="Why?">
        <option value="scam">Scam or fake listing</option>
        <option value="inappropriate">Something inappropriate</option>
        <option value="other">Something else</option>
      </select>
      <input value={details} onChange={(e) => setDetails(e.target.value.slice(0, 500))} placeholder="What is wrong? (optional)" className={inputClass} />
      <button type="button" onClick={() => send.mutate()} disabled={send.isPending} className="w-full px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold">Send the report</button>
      {send.error && <p className="text-xs text-red-700">{send.error.message}</p>}
    </div>
  );
}

/** A rental booking (inside the bookings' sheet): the period, the money and each side's next step. */
export function RentalBooking({ booking: b, onChange: changed, onError }) {
  // A step that worked clears the message an earlier one left (a wrong code, say).
  const onChange = (data) => { onError({ message: '' }); changed(data); };
  const r = b.rental;
  const accept = useMutation({ mutationFn: () => neighbourApi.acceptRental(b.id), onSuccess: onChange, onError });
  const answer = useMutation({ mutationFn: (body) => neighbourApi.answerRentalCharges(b.id, body), onSuccess: onChange, onError });
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  return (
    <div className="space-y-3" data-testid="rental-booking">
      <div className="flex gap-3">
        {r.vehicle?.image_url ? <img src={r.vehicle.image_url} alt="" className="w-20 h-14 rounded-xl object-cover bg-stone-100" /> : <div className="w-20 h-14 rounded-xl bg-amber-50 flex items-center justify-center"><Car className="w-6 h-6 text-[#8a5332]" /></div>}
        <div className="min-w-0 text-xs text-stone-600">
          <p>{`From ${whenText(r.pickup_at)}`}</p>
          <p>{`To ${whenText(r.return_at)}`}</p>
          {r.vehicle?.registration && <p>Plate: <span className="font-bold" data-no-translate>{r.vehicle.registration}</span></p>}
        </div>
      </div>
      <p className="text-xs text-stone-600">
        {r.driver === 'chauffeur' ? 'With a driver' : 'Self-drive'} · {r.handover === 'delivery' ? 'Brought to you' : r.handover === 'airport' ? 'Airport' : 'Collected'}
        {r.handover_address && <> · <span data-no-translate>{r.handover_address}</span></>}
      </p>
      {r.driver_details?.name && <p className="text-xs text-stone-600">Driver: <span className="font-bold" data-no-translate>{r.driver_details.name}</span>{r.driver_details.licence_number && <> · <span data-no-translate>{r.driver_details.licence_number}</span></>}</p>}
      <div className="rounded-xl bg-stone-50 p-2.5 space-y-1">
        {(r.lines || []).map((l, i) => <p key={i} className={`flex justify-between gap-3 text-xs ${l.kind === 'discount' ? 'font-semibold text-emerald-700' : 'text-stone-600'}`}><span data-no-translate={l.kind === 'extra' ? '' : undefined}>{l.label}</span><span>{l.amount_rwf < 0 ? `− ${rwf(-l.amount_rwf)}` : rwf(l.amount_rwf)}</span></p>)}
        {r.deposit_rwf > 0 && <p className="flex justify-between gap-3 text-xs text-stone-600"><span>Refundable deposit</span><span>{rwf(r.deposit_rwf)}</span></p>}
        <p className="flex justify-between gap-3 pt-1 border-t border-stone-200 font-bold"><span>Total</span><span>{rwf(b.price_rwf)}</span></p>
      </div>

      {b.status === 'requested' && b.role === 'customer' && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{`Waiting for the owner to accept${b.expires_at ? ` (until ${whenText(b.expires_at)})` : ''}. You pay once they accept.`}</p>}
      {b.can_accept && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 space-y-2">
          <p className="text-xs text-amber-900">{`New request${b.expires_at ? `: answer by ${whenText(b.expires_at)}` : ''}. Or decline it below.`}</p>
          <button type="button" data-testid="accept-rental" onClick={() => accept.mutate()} disabled={accept.isPending} className={`${btnPrimary} w-full`}><Check className="w-4 h-4" /> Accept the request</button>
        </div>
      )}
      {b.role === 'customer' && b.status === 'confirmed' && b.confirmation_code && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3 text-center">
          <p className="text-xs text-emerald-800">Your code: give it to the owner when you collect the car</p>
          <p className="text-3xl font-black tracking-[0.3em] text-emerald-900" data-no-translate>{b.confirmation_code}</p>
        </div>
      )}
      {b.can_handover && <HandoverForm booking={b} onChange={onChange} onError={onError} />}
      {b.handover_blocked && <p className="text-[11px] font-semibold text-amber-800">{b.handover_blocked}</p>}
      {r.pickup && <ConditionRecord title="Handed over" record={r.pickup} />}
      {b.can_return && <ReturnForm booking={b} onChange={onChange} onError={onError} />}
      {r.return && <ConditionRecord title="Returned" record={r.return} />}
      {(r.extra_charges || []).length > 0 && (
        <div className="rounded-xl border border-stone-200 p-2.5 space-y-1">
          <p className="text-xs font-bold text-stone-700">Extra charges (from the deposit)</p>
          {r.extra_charges.map((c) => <p key={c.id} className="flex justify-between gap-3 text-xs text-stone-600"><span data-no-translate={c.kind === 'mileage' ? undefined : ''}>{c.label}{c.note ? ` · ${c.note}` : ''}</span><span>{rwf(c.amount_rwf)}</span></p>)}
          <p className="flex justify-between gap-3 pt-1 border-t border-stone-200 text-xs font-bold"><span>In all</span><span>{rwf(r.extra_charges_rwf)}</span></p>
          {r.charges_status === 'disputed' && <p className="text-[11px] font-semibold text-amber-800">Disputed: KitchenLink will decide.</p>}
          {r.charges_status === 'resolved' && <p className="text-[11px] text-stone-600">{`KitchenLink decided: ${rwf(b.fee_rwf)} kept by the owner.`}</p>}
        </div>
      )}
      {b.can_answer_charges && !disputing && (
        <div className="flex gap-2">
          <button type="button" data-testid="accept-charges" onClick={() => answer.mutate({ decision: 'accept' })} disabled={answer.isPending} className={`${btnPrimary} flex-1`}>Accept the charges</button>
          <button type="button" onClick={() => setDisputing(true)} className={`${btnSoft} flex-1`}>Dispute</button>
        </div>
      )}
      {disputing && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder="What do you disagree with?" className={inputClass} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setDisputing(false)} className={`${btnSoft} flex-1`}>Back</button>
            <button type="button" onClick={() => answer.mutate({ decision: 'dispute', note }, { onSuccess: () => setDisputing(false) })} disabled={answer.isPending} className={`${btnPrimary} flex-1`}>Send</button>
          </div>
        </div>
      )}
      {b.status === 'completed' && r.deposit_refund_rwf != null && <p className="text-xs text-stone-600">{`Deposit back to the customer: ${rwf(r.deposit_refund_rwf)}.`}</p>}
    </div>
  );
}

function ConditionRecord({ title, record }) {
  return (
    <div className="rounded-xl border border-stone-200 p-2.5 text-xs text-stone-600 space-y-0.5">
      <p className="font-bold text-stone-700">{`${title} ${whenText(record.at)}`}</p>
      <p>{`${Number(record.mileage_km).toLocaleString()} km · fuel ${fuelLabel(record.fuel_level)}`}</p>
      {record.condition && <p data-no-translate>{record.condition}</p>}
      {record.damage && <p data-no-translate>Damage: {record.damage}</p>}
      {(record.photos || []).length > 0 && <div className="flex gap-1.5 flex-wrap pt-1">{record.photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="w-14 h-14 rounded-lg object-cover" /></a>)}</div>}
    </div>
  );
}

function ConditionFields({ value, onChange }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <input value={value.mileage_km} onChange={(e) => onChange({ mileage_km: e.target.value.replace(/\D/g, '').slice(0, 7) })} inputMode="numeric" placeholder="Mileage (km)" aria-label="Mileage (km)" className={inputClass} />
        <select value={value.fuel_level} onChange={(e) => onChange({ fuel_level: e.target.value })} className={inputClass} aria-label="Fuel">
          <option value="">Fuel level</option>
          {FUEL_LEVELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <input value={value.condition} onChange={(e) => onChange({ condition: e.target.value.slice(0, 500) })} placeholder="Condition (optional)" className={inputClass} />
      <input value={value.damage} onChange={(e) => onChange({ damage: e.target.value.slice(0, 500) })} placeholder="Damage seen (optional)" className={inputClass} />
    </>
  );
}

function StagePhotos({ booking: b, stage, onChange, onError }) {
  const photos = (b.rental.photos || []).filter((p) => p.stage === stage);
  const add = useMutation({
    mutationFn: async (file) => neighbourApi.addRentalPhoto(b.id, stage, await shrinkImage(file)),
    onSuccess: onChange,
    onError,
  });
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {photos.map((p) => <img key={p.id} src={p.url} alt="" className="w-12 h-12 rounded-lg object-cover" />)}
      <label className={`${btnSoft} cursor-pointer`}>
        {add.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />} Add a photo
        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) add.mutate(f); }} />
      </label>
    </div>
  );
}

function HandoverForm({ booking: b, onChange, onError }) {
  const [v, setV] = useState({ code: '', mileage_km: '', fuel_level: '', condition: '', damage: '' });
  const go = useMutation({ mutationFn: () => neighbourApi.handoverRental(b.id, { ...v, mileage_km: Number(v.mileage_km) }), onSuccess: onChange, onError });
  return (
    <div className="space-y-2 rounded-2xl border border-stone-200 p-3" data-testid="handover-form">
      <p className="text-xs font-bold text-stone-700">Hand over the car</p>
      <p className="text-[11px] text-stone-500">Check the car with the customer, take photos, then enter their 4-digit code.</p>
      <StagePhotos booking={b} stage="pickup" onChange={onChange} onError={onError} />
      <ConditionFields value={v} onChange={(patch) => setV({ ...v, ...patch })} />
      <div className="flex gap-2">
        <input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="Code" aria-label="Customer's code" className={`${inputClass} w-28`} />
        <button type="button" data-testid="handover-submit" disabled={v.code.length !== 4 || !v.mileage_km || !v.fuel_level || go.isPending} onClick={() => go.mutate()} className={`${btnPrimary} flex-1`}>Hand over</button>
      </div>
    </div>
  );
}

function ReturnForm({ booking: b, onChange, onError }) {
  const [v, setV] = useState({ mileage_km: '', fuel_level: '', condition: '', damage: '' });
  const [charges, setCharges] = useState([]);
  const r = b.rental;
  const go = useMutation({
    mutationFn: () => neighbourApi.returnRental(b.id, { ...v, mileage_km: Number(v.mileage_km), charges: charges.filter((c) => c.label && c.amount_rwf).map((c) => ({ ...c, amount_rwf: Number(c.amount_rwf) })) }),
    onSuccess: onChange,
    onError,
  });
  return (
    <div className="space-y-2 rounded-2xl border border-stone-200 p-3" data-testid="return-form">
      <p className="text-xs font-bold text-stone-700">The car is back</p>
      {r.included_km && <p className="text-[11px] text-stone-500">{`${r.included_km} km included. Extra kilometres are added by themselves.`}</p>}
      <StagePhotos booking={b} stage="return" onChange={onChange} onError={onError} />
      <ConditionFields value={v} onChange={(patch) => setV({ ...v, ...patch })} />
      {charges.map((c, i) => (
        <div key={i} className="flex gap-1.5">
          <input value={c.label} onChange={(e) => setCharges(charges.map((x, j) => (j === i ? { ...x, label: e.target.value.slice(0, 80) } : x)))} placeholder="Charge for (fuel, cleaning, damage…)" className={`${inputClass} min-w-0`} />
          <input value={c.amount_rwf} onChange={(e) => setCharges(charges.map((x, j) => (j === i ? { ...x, amount_rwf: e.target.value.replace(/\D/g, '').slice(0, 8) } : x)))} inputMode="numeric" placeholder="RWF" className={`${inputClass} w-28`} />
          <button type="button" onClick={() => setCharges(charges.filter((_, j) => j !== i))} aria-label="Remove" className="p-2 text-stone-500"><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => setCharges([...charges, { label: '', amount_rwf: '', note: '' }])} className="text-xs font-bold text-[#542813]">+ Add an extra charge</button>
      <p className="text-[11px] text-stone-500">{`Charges come out of the deposit (${rwf(r.deposit_rwf)} at most). The customer accepts them or KitchenLink decides.`}</p>
      <button type="button" data-testid="return-submit" disabled={!v.mileage_km || !v.fuel_level || go.isPending} onClick={() => go.mutate()} className={`${btnPrimary} w-full`}>Record the return</button>
    </div>
  );
}

/* ---------------------------------- fleet ---------------------------------- */

export function MyFleet() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['neighbour', 'rental-fleet'], queryFn: neighbourApi.myFleet });
  const [editing, setEditing] = useState(null);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['neighbour', 'rental-fleet'] });
  const data = query.data;
  if (query.isLoading) return <p className="text-sm text-stone-400">Loading…</p>;
  if (query.error) return <p className="text-sm text-red-600">{query.error.message}</p>;
  if (editing) return <VehicleForm vehicle={editing === 'new' ? null : editing} onDone={() => { setEditing(null); refresh(); }} onCancel={() => setEditing(null)} />;
  if (agreementOpen) return <AgreementForm agreement={data.agreement} onDone={() => { setAgreementOpen(false); refresh(); }} onCancel={() => setAgreementOpen(false)} />;
  return (
    <div className="space-y-3" data-testid="my-fleet">
      {!data.settings.car_rental && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Car rental is paused by KitchenLink for now.</p>}
      {data.settings.review && <p className="text-xs text-stone-500">New cars are checked by KitchenLink before customers see them.</p>}
      <div className="flex gap-2">
        <button type="button" data-testid="add-vehicle" onClick={() => setEditing('new')} className={`${btnPrimary} flex-1`}><Plus className="w-4 h-4" /> Add a car</button>
        <button type="button" data-testid="edit-agreement" onClick={() => setAgreementOpen(true)} className={btnSoft}><Pencil className="w-4 h-4" /> Rental agreement</button>
      </div>
      {data.vehicles.length === 0 ? (
        <p className="py-8 text-center text-sm text-stone-500">No cars yet. Add your first car to rent it out.</p>
      ) : (
        <ul className="grid sm:grid-cols-2 gap-3">
          {data.vehicles.map((v) => <FleetCard key={v.id} vehicle={v} onEdit={() => setEditing(v)} onChanged={refresh} />)}
        </ul>
      )}
    </div>
  );
}

function FleetCard({ vehicle: v, onEdit, onChanged }) {
  const [error, setError] = useState('');
  const [blocking, setBlocking] = useState(false);
  const onError = (e) => setError(e.message);
  const remove = useMutation({ mutationFn: () => neighbourApi.deleteVehicle(v.id), onSuccess: onChanged, onError });
  const toggle = useMutation({ mutationFn: () => neighbourApi.updateVehicle(v.id, { published: !v.published }), onSuccess: onChanged, onError });
  const addPhoto = useMutation({ mutationFn: async (file) => neighbourApi.addVehicleImage(v.id, await shrinkImage(file)), onSuccess: onChanged, onError });
  const dropPhoto = useMutation({ mutationFn: (imageId) => neighbourApi.deleteVehicleImage(v.id, imageId), onSuccess: onChanged, onError });
  const unblock = useMutation({ mutationFn: (blockId) => neighbourApi.deleteVehicleBlock(v.id, blockId), onSuccess: onChanged, onError });
  return (
    <VehicleCard vehicle={v} onOpen={onEdit}>
      <div className="px-3 pb-3 space-y-2 text-xs">
        <p className="text-stone-600"><span data-no-translate>{v.registration}</span>{v.upcoming_rentals > 0 && ` · ${v.upcoming_rentals} upcoming`}{v.requests > 0 && <span className="font-bold text-amber-700">{` · ${v.requests} to answer`}</span>}</p>
        {!v.published && <p className="font-semibold text-stone-500">Hidden from customers</p>}
        {v.review.status === 'pending' && <p className="font-semibold text-amber-700">Waiting for KitchenLink's check</p>}
        {v.review.status === 'paused' && <p className="font-semibold text-red-700">{`Paused by KitchenLink: ${v.review.note}`}</p>}
        <div className="flex gap-1.5 flex-wrap">
          {v.images.map((img) => (
            <span key={img.id} className="relative">
              <img src={img.url} alt="" className="w-12 h-12 rounded-lg object-cover" />
              <button type="button" onClick={() => dropPhoto.mutate(img.id)} aria-label="Remove photo" className="absolute -top-1 -right-1 bg-white rounded-full shadow p-0.5"><X className="w-3 h-3" /></button>
            </span>
          ))}
          {v.images.length < 8 && (
            <label className={`${btnSoft} cursor-pointer`}>
              {addPhoto.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />} Photo
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPhoto.mutate(f); }} />
            </label>
          )}
        </div>
        {v.blocked.length > 0 && (
          <ul className="space-y-0.5 text-stone-600">
            {v.blocked.map((b) => <li key={b.id} className="flex items-center justify-between gap-2"><span>{`${b.reason === 'maintenance' ? 'Maintenance' : 'Not available'}: ${whenText(b.from)} → ${whenText(b.to)}`}</span><button type="button" onClick={() => unblock.mutate(b.id)} aria-label="Remove" className="text-stone-400"><X className="w-3.5 h-3.5" /></button></li>)}
          </ul>
        )}
        {blocking ? <BlockForm vehicle={v} onDone={() => { setBlocking(false); onChanged(); }} onCancel={() => setBlocking(false)} /> : (
          <div className="flex gap-1.5 flex-wrap">
            <button type="button" onClick={onEdit} className={btnSoft}><Pencil className="w-3.5 h-3.5" /> Edit</button>
            <button type="button" onClick={() => setBlocking(true)} className={btnSoft}>Block dates</button>
            <button type="button" onClick={() => toggle.mutate()} className={btnSoft}>{v.published ? 'Hide' : 'Show to customers'}</button>
            <button type="button" onClick={() => { if (window.confirm('Remove this car?')) remove.mutate(); }} className={`${btnSoft} text-red-600`}><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        )}
        {error && <p className="font-semibold text-red-600">{error}</p>}
      </div>
    </VehicleCard>
  );
}

function BlockForm({ vehicle, onDone, onCancel }) {
  const today = rwandaParts(new Date().toISOString()).date;
  const [v, setV] = useState({ from: today, to: today, reason: 'maintenance', note: '' });
  const go = useMutation({ mutationFn: () => neighbourApi.addVehicleBlock(vehicle.id, { from: fromRwanda(v.from, '00:00'), to: fromRwanda(v.to, '23:59'), reason: v.reason, note: v.note }), onSuccess: onDone });
  return (
    <div className="space-y-2 rounded-xl bg-stone-50 p-2.5">
      <div className="grid grid-cols-2 gap-2">
        <input type="date" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} aria-label="From" className={inputClass} />
        <input type="date" value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} aria-label="To" className={inputClass} />
      </div>
      <select value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} className={inputClass} aria-label="Why"><option value="maintenance">Maintenance</option><option value="unavailable">Not available</option></select>
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={`${btnSoft} flex-1`}>Back</button>
        <button type="button" onClick={() => go.mutate()} disabled={go.isPending} className={`${btnPrimary} flex-1`}>Block</button>
      </div>
      {go.error && <p className="text-xs font-semibold text-red-600">{go.error.message}</p>}
    </div>
  );
}

const num = (s) => (s === '' || s == null ? null : Number(s));
const str = (n) => (n == null ? '' : String(n));

function VehicleForm({ vehicle, onDone, onCancel }) {
  const v = vehicle;
  const [f, setF] = useState(() => ({
    brand: v?.brand || '', model: v?.model || '', year: str(v?.year), daily: str(v?.tariff?.daily_rwf), registration: v?.registration || '',
    category: v?.category || 'sedan', transmission: v?.transmission || 'automatic', fuel: v?.fuel || 'petrol', seats: str(v?.seats ?? 5),
    hourly: str(v?.tariff?.hourly_rwf), weekly: str(v?.tariff?.weekly_rwf), monthly: str(v?.tariff?.monthly_rwf), min_hours: str(v?.tariff?.min_hours ?? 1),
    custom: v?.tariff?.custom || [], discounts: v?.tariff?.discounts || [],
    self_drive: v?.options?.self_drive !== false, chauffeur: v?.options?.chauffeur === true, chauffeur_rwf_per_day: str(v?.options?.chauffeur_rwf_per_day),
    pickup: v?.options?.pickup !== false, delivery: v?.options?.delivery === true, delivery_rwf: str(v?.options?.delivery_rwf), airport: v?.options?.airport === true, airport_rwf: str(v?.options?.airport_rwf),
    mileage_km_per_day: str(v?.options?.mileage_km_per_day), extra_km_rwf: str(v?.options?.extra_km_rwf),
    insurance: v?.options?.insurance || [], extras: v?.options?.extras || [],
    deposit_rwf: str(v?.deposit_rwf ?? ''), buffer_minutes: str(v?.buffer_minutes ?? 120), instant_booking: v?.instant_booking === true,
    description: v?.description || '', status: v?.own_status || 'available',
  }));
  const [area, setArea] = useState(v?.location?.label || '');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState(v?.location?.lat != null ? { lat: String(v.location.lat), lng: String(v.location.lng) } : { lat: '', lng: '' });
  const [photo, setPhoto] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const digits = (key, max = 8) => (e) => set({ [key]: e.target.value.replace(/\D/g, '').slice(0, max) });
  const save = useMutation({
    mutationFn: () => {
      const label = [address, area].filter(Boolean).join(', ');
      const body = {
        brand: f.brand, model: f.model, year: num(f.year), registration: f.registration,
        category: f.category, transmission: f.transmission, fuel: f.fuel, seats: num(f.seats),
        description: f.description, status: f.status,
        tariff: {
          hourly_rwf: num(f.hourly), daily_rwf: num(f.daily), weekly_rwf: num(f.weekly), monthly_rwf: num(f.monthly), min_hours: num(f.min_hours) || 1,
          custom: f.custom.map((c) => ({ ...c, hours: num(c.hours), price_rwf: num(c.price_rwf) })),
          discounts: f.discounts.map((d) => ({ min_days: num(d.min_days), percent: num(d.percent) })),
        },
        options: {
          self_drive: f.self_drive, chauffeur: f.chauffeur, chauffeur_rwf_per_day: num(f.chauffeur_rwf_per_day),
          pickup: f.pickup, delivery: f.delivery, delivery_rwf: num(f.delivery_rwf), airport: f.airport, airport_rwf: num(f.airport_rwf),
          mileage_km_per_day: num(f.mileage_km_per_day), extra_km_rwf: num(f.extra_km_rwf),
          insurance: f.insurance.map((i) => ({ ...i, rwf_per_day: num(i.rwf_per_day) })),
          extras: f.extras.map((x) => ({ ...x, price_rwf: num(x.price_rwf) })),
        },
        deposit_rwf: num(f.deposit_rwf) || 0,
        buffer_minutes: num(f.buffer_minutes) ?? 120,
        instant_booking: f.instant_booking,
        ...(label ? { location: { label, lat: coords?.lat ? Number(coords.lat) : null, lng: coords?.lng ? Number(coords.lng) : null } } : {}),
        ...(photo ? { image_base64: photo } : {}),
      };
      return v ? neighbourApi.updateVehicle(v.id, body) : neighbourApi.createVehicle(body);
    },
    onSuccess: onDone,
    onError: (e) => setError(e.message),
  });
  const pickPhoto = async (file) => {
    if (!file) return;
    try { setPhoto(await shrinkImage(file)); } catch (e) { setError(e.message || 'This photo could not be used.'); }
  };
  const rows = (key, blank, render) => (
    <div className="space-y-1.5">
      {f[key].map((row, i) => (
        <div key={i} className="flex gap-1.5 items-center">
          {render(row, (patch) => set({ [key]: f[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) }))}
          <button type="button" onClick={() => set({ [key]: f[key].filter((_, j) => j !== i) })} aria-label="Remove" className="p-1.5 text-stone-400"><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => set({ [key]: [...f[key], blank] })} className="text-xs font-bold text-[#542813]">+ Add</button>
    </div>
  );
  const small = `${inputClass} min-w-0`;
  return (
    <div className="space-y-3" data-testid="vehicle-form">
      <p className="font-black text-gray-900">{v ? 'Edit the car' : 'Add a car'}</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Make"><input value={f.brand} onChange={(e) => set({ brand: e.target.value.slice(0, 40) })} placeholder="Toyota" className={inputClass} data-testid="vehicle-brand" /></Field>
        <Field label="Model"><input value={f.model} onChange={(e) => set({ model: e.target.value.slice(0, 40) })} placeholder="RAV4" className={inputClass} data-testid="vehicle-model" /></Field>
        <Field label="Year"><input value={f.year} onChange={digits('year', 4)} inputMode="numeric" placeholder="2020" className={inputClass} data-testid="vehicle-year" /></Field>
        <Field label="Price per day (RWF)"><input value={f.daily} onChange={digits('daily')} inputMode="numeric" placeholder="40000" className={inputClass} data-testid="vehicle-daily" /></Field>
      </div>
      <Field label="Plate number" hint="Only you, KitchenLink and confirmed customers see it."><input value={f.registration} onChange={(e) => set({ registration: e.target.value.toUpperCase().slice(0, 20) })} placeholder="RAD 123 A" className={inputClass} data-testid="vehicle-plate" /></Field>
      {!v && (
        <Field label="Photo (optional)">
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickPhoto(e.target.files?.[0])} className="block text-xs" />
          {photo && <img src={photo} alt="" className="mt-2 w-24 h-16 rounded-xl object-cover" />}
        </Field>
      )}
      <button type="button" onClick={() => setMore(!more)} className="text-xs font-bold text-[#542813]">{more ? 'Fewer details' : 'More details (optional)'}</button>
      {more && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Kind"><select value={f.category} onChange={(e) => set({ category: e.target.value })} className={inputClass}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Seats"><input value={f.seats} onChange={digits('seats', 2)} inputMode="numeric" className={inputClass} /></Field>
            <Field label="Gearbox"><select value={f.transmission} onChange={(e) => set({ transmission: e.target.value })} className={inputClass}><option value="automatic">Automatic</option><option value="manual">Manual</option></select></Field>
            <Field label="Fuel"><select value={f.fuel} onChange={(e) => set({ fuel: e.target.value })} className={inputClass}>{['petrol', 'diesel', 'hybrid', 'electric'].map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select></Field>
          </div>
          <div>
            <span className="text-xs font-bold text-stone-700">Where customers collect it</span>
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
                place="where the car is"
                placeSpot="the exact spot"
                currentLocationHint="With the car now? Tap “Use where I am now”. Otherwise, type the area and street, or tap the map."
                simple
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Per hour"><input value={f.hourly} onChange={digits('hourly')} inputMode="numeric" className={inputClass} /></Field>
            <Field label="Per week"><input value={f.weekly} onChange={digits('weekly')} inputMode="numeric" className={inputClass} /></Field>
            <Field label="Per month"><input value={f.monthly} onChange={digits('monthly')} inputMode="numeric" className={inputClass} /></Field>
          </div>
          <Field label="Shortest rental (hours)"><input value={f.min_hours} onChange={digits('min_hours', 3)} inputMode="numeric" className={inputClass} /></Field>
          <div>
            <p className="text-xs font-bold text-stone-700">Your own periods (for example Weekend, 48 hours)</p>
            {rows('custom', { label: '', hours: '', price_rwf: '' }, (row, upd) => (
              <>
                <input value={row.label} onChange={(e) => upd({ label: e.target.value.slice(0, 30) })} placeholder="Name" className={small} />
                <input value={str(row.hours)} onChange={(e) => upd({ hours: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="Hours" className={`${inputClass} w-20`} />
                <input value={str(row.price_rwf)} onChange={(e) => upd({ price_rwf: e.target.value.replace(/\D/g, '').slice(0, 8) })} inputMode="numeric" placeholder="RWF" className={`${inputClass} w-24`} />
              </>
            ))}
          </div>
          <div>
            <p className="text-xs font-bold text-stone-700">Discounts for long rentals</p>
            {rows('discounts', { min_days: '', percent: '' }, (row, upd) => (
              <>
                <input value={str(row.percent)} onChange={(e) => upd({ percent: e.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric" placeholder="% off" className={`${inputClass} w-20`} />
                <span className="text-xs text-stone-500 whitespace-nowrap">from</span>
                <input value={str(row.min_days)} onChange={(e) => upd({ min_days: e.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric" placeholder="days" className={`${inputClass} w-20`} />
                <span className="text-xs text-stone-500">days</span>
              </>
            ))}
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-stone-700">Driving</p>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.self_drive} onChange={(e) => set({ self_drive: e.target.checked })} /> Self-drive</label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.chauffeur} onChange={(e) => set({ chauffeur: e.target.checked })} /> With a driver</label>
            {f.chauffeur && <input value={f.chauffeur_rwf_per_day} onChange={digits('chauffeur_rwf_per_day')} inputMode="numeric" placeholder="Driver, RWF a day" className={inputClass} />}
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-stone-700">Getting the car</p>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.pickup} onChange={(e) => set({ pickup: e.target.checked })} /> The customer collects it</label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.delivery} onChange={(e) => set({ delivery: e.target.checked })} /> I bring it to them</label>
            {f.delivery && <input value={f.delivery_rwf} onChange={digits('delivery_rwf')} inputMode="numeric" placeholder="Delivery fee, RWF (empty: free)" className={inputClass} />}
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.airport} onChange={(e) => set({ airport: e.target.checked })} /> Airport pickup</label>
            {f.airport && <input value={f.airport_rwf} onChange={digits('airport_rwf')} inputMode="numeric" placeholder="Airport fee, RWF (empty: free)" className={inputClass} />}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Km included a day" hint="Empty: no limit"><input value={f.mileage_km_per_day} onChange={digits('mileage_km_per_day', 4)} inputMode="numeric" className={inputClass} /></Field>
            <Field label="Each km more (RWF)"><input value={f.extra_km_rwf} onChange={digits('extra_km_rwf', 6)} inputMode="numeric" className={inputClass} /></Field>
            <Field label="Refundable deposit (RWF)"><input value={f.deposit_rwf} onChange={digits('deposit_rwf')} inputMode="numeric" className={inputClass} data-testid="vehicle-deposit" /></Field>
            <Field label="Time between rentals (minutes)"><input value={f.buffer_minutes} onChange={digits('buffer_minutes', 4)} inputMode="numeric" className={inputClass} /></Field>
          </div>
          <div>
            <p className="text-xs font-bold text-stone-700">Insurance options</p>
            {rows('insurance', { name: '', rwf_per_day: '', required: false }, (row, upd) => (
              <>
                <input value={row.name} onChange={(e) => upd({ name: e.target.value.slice(0, 60) })} placeholder="Name" className={small} />
                <input value={str(row.rwf_per_day)} onChange={(e) => upd({ rwf_per_day: e.target.value.replace(/\D/g, '').slice(0, 7) })} inputMode="numeric" placeholder="RWF a day" className={`${inputClass} w-24`} />
                <label className="flex items-center gap-1 text-[11px] whitespace-nowrap"><input type="checkbox" checked={row.required === true} onChange={(e) => upd({ required: e.target.checked })} /> Required</label>
              </>
            ))}
          </div>
          <div>
            <p className="text-xs font-bold text-stone-700">Extras (child seat, GPS…)</p>
            {rows('extras', { name: '', price_rwf: '', per: 'rental' }, (row, upd) => (
              <>
                <input value={row.name} onChange={(e) => upd({ name: e.target.value.slice(0, 60) })} placeholder="Name" className={small} />
                <input value={str(row.price_rwf)} onChange={(e) => upd({ price_rwf: e.target.value.replace(/\D/g, '').slice(0, 7) })} inputMode="numeric" placeholder="RWF" className={`${inputClass} w-20`} />
                <select value={row.per} onChange={(e) => upd({ per: e.target.value })} className={`${inputClass} w-24`}><option value="rental">once</option><option value="day">a day</option></select>
              </>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.instant_booking} onChange={(e) => set({ instant_booking: e.target.checked })} /> Instant booking (customers pay at once, no request to accept)</label>
          <Field label="Status"><select value={f.status} onChange={(e) => set({ status: e.target.value })} className={inputClass}><option value="available">Available</option><option value="maintenance">In maintenance</option><option value="inactive">Not offered</option></select></Field>
          <Field label="Description"><textarea value={f.description} onChange={(e) => set({ description: e.target.value.slice(0, 1000) })} rows={3} className={inputClass} /></Field>
        </div>
      )}
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={`${btnSoft} flex-1`}>Cancel</button>
        <button type="button" data-testid="vehicle-save" onClick={() => { setError(''); save.mutate(); }} disabled={save.isPending} className={`${btnPrimary} flex-1`}>Save</button>
      </div>
    </div>
  );
}

function AgreementForm({ agreement, onDone, onCancel }) {
  const a = agreement || {};
  const r = a.requirements || {};
  const [f, setF] = useState({ terms: a.terms || '', fuel_policy: a.fuel_policy || '', late_return: a.late_return || '', min_age: str(r.min_age), licence_years_min: str(r.licence_years_min), licence_required: r.licence_required !== false, id_required: r.id_required === true, other: r.other || '' });
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const save = useMutation({
    mutationFn: () => neighbourApi.updateRentalAgreement({ terms: f.terms, fuel_policy: f.fuel_policy, late_return: f.late_return, requirements: { min_age: num(f.min_age), licence_years_min: num(f.licence_years_min), licence_required: f.licence_required, id_required: f.id_required, other: f.other } }),
    onSuccess: onDone,
  });
  return (
    <div className="space-y-3" data-testid="agreement-form">
      <p className="font-black text-gray-900">Rental agreement</p>
      <p className="text-xs text-stone-500">Customers read and accept it before booking any of your cars.</p>
      <Field label="Terms"><textarea value={f.terms} onChange={(e) => set({ terms: e.target.value.slice(0, 4000) })} rows={5} placeholder="Return the car clean. No smoking. …" className={inputClass} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Minimum age"><input value={f.min_age} onChange={(e) => set({ min_age: e.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric" className={inputClass} /></Field>
        <Field label="Years with a licence"><input value={f.licence_years_min} onChange={(e) => set({ licence_years_min: e.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric" className={inputClass} /></Field>
      </div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.licence_required} onChange={(e) => set({ licence_required: e.target.checked })} /> A driving licence number is needed</label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.id_required} onChange={(e) => set({ id_required: e.target.checked })} /> An ID or passport number is needed</label>
      <Field label="Fuel policy"><input value={f.fuel_policy} onChange={(e) => set({ fuel_policy: e.target.value.slice(0, 200) })} placeholder="Return it with the same fuel level" className={inputClass} /></Field>
      <Field label="Late return"><input value={f.late_return} onChange={(e) => set({ late_return: e.target.value.slice(0, 200) })} placeholder="Each hour late is charged per hour" className={inputClass} /></Field>
      <Field label="Anything else"><input value={f.other} onChange={(e) => set({ other: e.target.value.slice(0, 300) })} className={inputClass} /></Field>
      {save.error && <p className="text-xs font-semibold text-red-600">{save.error.message}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={`${btnSoft} flex-1`}>Cancel</button>
        <button type="button" data-testid="agreement-save" onClick={() => save.mutate()} disabled={save.isPending} className={`${btnPrimary} flex-1`}>Save</button>
      </div>
    </div>
  );
}
