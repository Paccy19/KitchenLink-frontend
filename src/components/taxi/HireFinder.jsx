import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Clock, PackageOpen, Search, Users } from 'lucide-react';
import { DriverBadge, rwf, timeText } from './TaxiShell';
import TaxiRouteMap from './TaxiRouteMap';
import PlaceField from './PlaceField';
import ModalPortal from '../common/ModalPortal';
import { formatDuration, formatMeters, taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useLocation as useMyLocation } from '../../context/LocationContext';
import { useToast } from '../common/Toast';
import { MOVE_KINDS, findLabel, useTaxiCategory } from './taxiCategories';

const NOW_TONE = {
  available: 'bg-emerald-100 text-emerald-800',
  in_use: 'bg-amber-100 text-amber-800',
  booked: 'bg-amber-100 text-amber-800',
  off_duty: 'bg-stone-200 text-stone-600',
};

/** "Available", "In use", "Off duty", "Booked at that time". */
export function NowBadge({ now, label }) {
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-black whitespace-nowrap ${NOW_TONE[now] || NOW_TONE.off_duty}`}>{label}</span>;
}

/**
 * TAXI and MOVE IN/OUT, each working its own way:
 * - TAXI: full-time taxis are always listed (Available, In use, Off duty).
 *   Say where from and where to, see the price, take an available one.
 * - MOVE IN/OUT: pick the vehicle by what it fits (rifani, pickup, truck), now
 *   or a date, loaders and what you are moving; the driver accepts the job.
 * Either way you pay in the app and it is then a ride like any other.
 */
export default function HireFinder({ service, kind }) {
  const { coords } = useMyLocation();
  const { choose } = useTaxiCategory();
  const [pickup, setPickup] = useState(null);
  const [dropoff, setDropoff] = useState(null);
  const [when, setWhen] = useState('now');
  const [date, setDate] = useState('');
  const [loaders, setLoaders] = useState(0);
  const [items, setItems] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState(null);
  const move = service === 'move';
  const options = useQuery({ queryKey: ['taxi', 'move-options'], queryFn: taxiApi.moveOptions, enabled: move, staleTime: 5 * 60 * 1000 });
  // TAXI: every taxi near you, always shown, refreshed (In use changes).
  const taxis = useQuery({ queryKey: ['taxi', 'taxis', coords?.lat, coords?.lng], queryFn: () => taxiApi.taxis(coords), enabled: !move, refetchInterval: 20000 });
  const plural = move ? (MOVE_KINDS.find((k) => k.id === kind)?.plural || 'vehicles').toLowerCase() : 'taxis';
  const whenValue = move && when === 'date' && date ? new Date(date).toISOString() : 'now';
  const reset = () => setResult(null);

  const find = async (event) => {
    event?.preventDefault();
    if (!pickup || !dropoff) return setError('Choose where from and where to.');
    if (move && when === 'date' && !date) return setError('Choose the date and time of your move.');
    setBusy(true);
    setError('');
    try {
      setResult(await taxiApi.hireVehicles({ service, kind, pickup, dropoff, when: whenValue, loaders: move ? loaders : undefined, items: move ? items : undefined }));
    } catch (e) {
      setResult(null);
      setError(e.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const routes = useMemo(() => (result ? [{ id: 'trip', coords: result.route, highlighted: true }] : []), [result]);
  const points = useMemo(() => [
    ...(pickup ? [{ lat: pickup.lat, lng: pickup.lng, emoji: 'A', color: '#2b1206', label: 'Pickup' }] : []),
    ...(dropoff ? [{ lat: dropoff.lat, lng: dropoff.lng, emoji: 'B', color: '#b5652b', label: 'Drop-off' }] : []),
  ], [pickup, dropoff]);

  const opt = options.data;
  const shown = result ? result.vehicles : !move ? (taxis.data?.taxis ?? []) : [];
  const pick = (v) => {
    if (!result) {
      setError('Say where from and where to first: then you see the price.');
      document.getElementById('rides')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setChosen(v);
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,440px)_1fr] gap-5">
      <div id="rides" className="scroll-mt-24 space-y-3">
        {move && (
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Vehicle">
            {(opt?.vehicles ?? MOVE_KINDS.map((k) => ({ kind: k.id, label: k.label }))).map((v) => (
              <button
                key={v.kind}
                type="button"
                role="radio"
                aria-checked={kind === v.kind}
                onClick={() => { choose('move', v.kind); reset(); }}
                className={`rounded-2xl border p-3 text-left ${kind === v.kind ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}
              >
                <span className="block font-black text-sm">{v.label}</span>
                {v.fits && <span className={`mt-1 block text-[11px] leading-snug ${kind === v.kind ? 'text-white/75' : 'text-stone-500'}`}>{v.fits}</span>}
                {v.rate_per_km_rwf && <span className={`mt-1 block text-[11px] font-bold ${kind === v.kind ? 'text-[#f7a23b]' : 'text-[#b5652b]'}`}>{rwf(v.rate_per_km_rwf)} per km</span>}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={find} className="rounded-3xl bg-white border border-stone-200 p-4 space-y-2">
          <PlaceField label={move ? 'Pick up from' : 'Pickup'} value={pickup} onChange={(p) => { setPickup(p); reset(); }} placeholder="Where are you?" allowMyLocation />
          <PlaceField label={move ? 'Deliver to' : 'Drop-off'} value={dropoff} onChange={(p) => { setDropoff(p); reset(); }} placeholder="Where are you going?" />
          {move && (
            <>
              <div>
                <span className="block text-xs font-bold text-stone-500 mb-1">When</span>
                <div className="grid grid-cols-2 gap-2">
                  {[['now', 'Now'], ['date', 'Choose a date']].map(([id, label]) => (
                    <button key={id} type="button" onClick={() => { setWhen(id); reset(); }} className={`py-2.5 rounded-xl border text-sm font-bold ${when === id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>{label}</button>
                  ))}
                </div>
                {when === 'date' && <input type="datetime-local" value={date} onChange={(e) => { setDate(e.target.value); reset(); }} aria-label="Date and time" className="mt-2 w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />}
              </div>
              <label className="block">
                <span className="block text-xs font-bold text-stone-500 mb-1">Loaders (people to help carry)</span>
                <select value={loaders} onChange={(e) => { setLoaders(Number(e.target.value)); reset(); }} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
                  {Array.from({ length: (opt?.max_loaders ?? 4) + 1 }, (_, n) => (
                    <option key={n} value={n}>{n === 0 ? 'No loaders' : `${n} ${n === 1 ? 'loader' : 'loaders'}${opt ? ` (+${rwf(n * opt.loader_rwf)})` : ''}`}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-stone-500 mb-1">What are you moving?</span>
                <textarea value={items} onChange={(e) => setItems(e.target.value)} rows={2} maxLength={500} placeholder="e.g. a sofa, a bed, a fridge and 10 boxes" className="w-full rounded-2xl border border-stone-200 px-3 py-2.5 text-sm" />
                <span className="block text-[11px] text-stone-400">You can add a photo after booking.</span>
              </label>
            </>
          )}
          <button type="submit" disabled={busy} className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-60">
            <Search className="w-4 h-4" /> {busy ? 'Looking…' : move ? findLabel(service, kind) : 'See the price'}
          </button>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </form>

        {result && (
          <div className="rounded-3xl bg-[#faf6f2] p-4 text-sm space-y-1" aria-live="polite">
            <div className="flex justify-between gap-3"><span className="text-stone-500">Distance</span><span className="font-bold">{formatMeters(result.distance_m)} · {formatDuration(result.duration_s)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-stone-500">{move ? MOVE_KINDS.find((k) => k.id === kind)?.label : 'Car'}: {rwf(result.rate_per_km_rwf)} per km</span><span className="font-bold">{rwf(result.distance_rwf)}</span></div>
            {result.loaders > 0 && <div className="flex justify-between gap-3"><span className="text-stone-500">{result.loaders} {result.loaders === 1 ? 'loader' : 'loaders'}</span><span className="font-bold">{rwf(result.loaders_rwf)}</span></div>}
            {move && <div className="flex justify-between gap-3"><span className="text-stone-500">When</span><span className="font-bold">{result.when === 'now' ? 'Now' : timeText(result.when)}</span></div>}
            <div className="flex justify-between gap-3 border-t border-stone-200 pt-2"><span className="font-bold">You pay</span><span className="font-black text-[#2b1206]">{rwf(result.total_rwf)}</span></div>
          </div>
        )}

        <div className="space-y-3">
          {!move && !result && <p className="text-sm font-bold text-stone-500">Taxis near you{taxis.data ? ` · ${(taxis.data.taxis || []).filter((t) => t.now === 'available').length} available` : ''}</p>}
          {result && <p className="text-sm font-bold text-stone-500">{shown.filter((v) => v.can_hire).length} of {shown.length} {plural} {move && result.when !== 'now' ? 'free at that time' : 'available now'}</p>}
          {!move && taxis.isPending && Array.from({ length: 3 }, (_, i) => <div key={i} className="h-24 rounded-3xl bg-stone-100 animate-pulse" />)}
          {(result || !move) && shown.length === 0 && !taxis.isPending && (
            <div className="rounded-3xl bg-white border border-stone-200 p-5">
              <p className="font-extrabold text-gray-900">No {plural} near you yet</p>
              <p className="mt-1 text-sm text-stone-500">{move ? 'Try another vehicle, or another date.' : 'Taxis appear here as drivers join KitchenLink.'}</p>
            </div>
          )}
          {shown.map((v) => (
            <div key={v.driver.id} className={`rounded-3xl bg-white border border-stone-200 p-4 ${v.can_hire ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-3">
                <DriverBadge driver={v.driver} />
                <NowBadge now={v.now} label={v.now_label} />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs text-stone-600"><Clock className="w-3.5 h-3.5" /> {formatMeters(v.distance_to_pickup_m)} away{v.can_hire ? ` · about ${v.minutes_away} min` : ''}</p>
                {v.can_hire
                  ? <button type="button" onClick={() => pick(v)} className="px-4 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs">{move ? `Hire · ${result ? rwf(v.total_rwf) : ''}` : result ? `Take this taxi · ${rwf(v.total_rwf)}` : 'Take this taxi'}</button>
                  : <span className="text-xs font-bold text-stone-400">{v.now === 'off_duty' ? 'Not working now' : 'Busy'}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
      <TaxiRouteMap routes={routes} points={points} className="h-[360px] lg:h-[560px] lg:sticky lg:top-24" fitKey={result ? `${result.distance_m}-${points.length}` : `p${points.length}`} />
      {chosen && result && (
        <HireModal service={service} kind={kind} vehicle={chosen} result={result} pickup={pickup} dropoff={dropoff} extras={{ when: whenValue, loaders: move ? loaders : undefined, items: move ? items : undefined }} onClose={() => setChosen(null)} onGone={() => { setChosen(null); find(); }} />
      )}
    </div>
  );
}

/** Confirm and pay: the mobile money number, then the booking page. */
function HireModal({ service, kind, vehicle, result, pickup, dropoff, extras, onClose, onGone }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { isAuthenticated, openAuthModal, user } = useAuth();
  const [phone, setPhone] = useState(user?.phone || '');
  const [busy, setBusy] = useState(false);
  const move = service === 'move';
  const pay = async () => {
    if (!isAuthenticated) return openAuthModal();
    setBusy(true);
    try {
      const booking = await taxiApi.hire({ service, kind, driverId: vehicle.driver.id, pickup, dropoff, phone, ...extras });
      if (booking.payment_error) toast.error(booking.payment_error);
      else toast.success(move ? 'Paid. The driver now accepts your move.' : booking.status === 'confirmed' ? 'Booked. Your taxi is coming.' : 'Approve the payment on your phone.');
      navigate(`/taxi/bookings/${booking.id}`);
    } catch (e) {
      toast.error(e.message);
      if (e.code === 'VEHICLE_NOT_AVAILABLE') onGone();
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-label="Confirm" className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-5 space-y-3">
          <h2 className="font-extrabold text-lg text-gray-900">{move ? `Hire this ${kind}` : 'Take this taxi'}</h2>
          <DriverBadge driver={vehicle.driver} />
          <dl className="text-sm space-y-1.5 rounded-2xl bg-[#faf6f2] p-3">
            <div className="flex justify-between gap-3"><dt className="text-stone-500">{move ? 'Pick up from' : 'Pickup'}</dt><dd className="font-bold text-right">{pickup?.address || 'Your point'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-stone-500">{move ? 'Deliver to' : 'Drop-off'}</dt><dd className="font-bold text-right">{dropoff?.address || 'Your point'}</dd></div>
            {move && <div className="flex justify-between gap-3"><dt className="text-stone-500 flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" /> When</dt><dd className="font-bold">{result.when === 'now' ? 'Now' : timeText(result.when)}</dd></div>}
            {move && result.loaders > 0 && <div className="flex justify-between gap-3"><dt className="text-stone-500 flex items-center gap-1"><Users className="w-3.5 h-3.5" /> Loaders</dt><dd className="font-bold">{result.loaders}</dd></div>}
            {move && extras.items && <div className="flex justify-between gap-3"><dt className="text-stone-500 flex items-center gap-1"><PackageOpen className="w-3.5 h-3.5" /> Items</dt><dd className="font-bold text-right">{extras.items}</dd></div>}
            <div className="flex justify-between gap-3 border-t border-stone-200 pt-2"><dt className="font-bold">You pay</dt><dd className="font-black text-[#2b1206]">{rwf(vehicle.total_rwf)}</dd></div>
          </dl>
          <p className="text-xs text-stone-500">
            {move
              ? 'You pay in the app now. The driver accepts the job (or you are refunded). Cancelling is free until the driver is on the way.'
              : 'You pay in the app now. KitchenLink pays the driver after the trip, and refunds you if the driver cancels. Cancelling is free until the driver is on the way.'}
          </p>
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Mobile money number</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07XXXXXXXX" className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
          </label>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
            <button type="button" disabled={busy || phone.trim().length < 10} onClick={pay} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">{busy ? 'Booking…' : `Pay ${rwf(vehicle.total_rwf)}`}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
