import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownUp, CarFront, Clock, Footprints, MapPinned, Route, Search, ShieldCheck, ShoppingBasket, Users, UtensilsCrossed } from 'lucide-react';
import ServiceSwitcher from '../components/home/ServiceSwitcher';
import ServiceHero, { HeroActions, heroButton } from '../components/home/ServiceHero';
import TaxiShell, { DriverBadge, rwf, timeText } from '../components/taxi/TaxiShell';
import TaxiRouteMap from '../components/taxi/TaxiRouteMap';
import PlaceField from '../components/taxi/PlaceField';
import ModalPortal from '../components/common/ModalPortal';
import EmptyState from '../components/common/EmptyState';
import { fetchHomeServices } from '../api/endpoints';
import { formatDuration, formatMeters, taxiApi, toApiPlace } from '../api/taxiApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';

const STEPS = [
  { icon: Route, title: 'Drivers share their trips', text: 'People already driving from one place to another offer their free seats.' },
  { icon: MapPinned, title: 'Find a ride going your way', text: 'Enter where you are and where you are going. We match you with drivers on your route.' },
  { icon: Users, title: 'Request a seat', text: 'See the driver, the car, the pickup point and the price before you ask for a seat.' },
  { icon: ShieldCheck, title: 'Verified drivers', text: 'Every driver and car is checked by KitchenLink before they can take passengers.' },
];

// The datetime-local value for "now" (local time).
const localNow = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

/**
 * TAXI. Until the service opens it says so; once open it is "Find a ride":
 * where from, where to and when, then the drivers on that route, best first,
 * each drawn on the map. No match: post a ride request for drivers to answer.
 */
export default function TaxiPage() {
  const { data } = useQuery({ queryKey: ['home', 'services'], queryFn: fetchHomeServices, staleTime: 60 * 1000 });
  const taxi = (data?.services ?? []).find((service) => service.code === 'taxi');
  if (!taxi?.available) return <ComingSoon />;
  return <FindRide />;
}

/** TAXI's hero: "Going somewhere? Share a ride", the driver photo in the arch. */
function TaxiHero({ intro, soon = false, children }) {
  return (
    <ServiceHero
      label="Taxi"
      tone="night"
      question="Going somewhere?"
      answer="Share a ride"
      intro={(
        <>
          {soon && <span className="mr-2 inline-flex rounded-full bg-[#f28c18] px-2.5 py-0.5 text-[11px] font-black text-white align-middle">Coming soon</span>}
          {intro}
        </>
      )}
      photo="/images/home/hero-taxi.jpg"
      photoSmall="/images/home/hero-taxi-sm.jpg"
      photoAlt="A smiling driver at the wheel with a passenger, on a green road in Kigali"
      photoPosition="object-[40%_50%]"
      badge={{ icon: ShieldCheck, title: 'Verified drivers', text: 'Checked by KitchenLink' }}
    >
      {children}
    </ServiceHero>
  );
}

function ComingSoon() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
      <ServiceSwitcher active="taxi" />
      <div className="mt-4 sm:mt-6">
        <TaxiHero
          intro="KitchenLink Taxi connects you with drivers already travelling your route. It is not open yet: we will let you know when you can book your first ride."
          soon
        >
          <HeroActions>
            <Link to="/" className={heroButton.main}><UtensilsCrossed className="w-4 h-4" /> Order food</Link>
            <Link to="/groceries" className={heroButton.light}><ShoppingBasket className="w-4 h-4" /> Buy groceries</Link>
          </HeroActions>
        </TaxiHero>
      </div>
      <section aria-label="How it works" className="mt-8">
        <h2 className="font-extrabold text-lg text-[#2b1206] mb-3">How it will work</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {STEPS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-3xl bg-white border border-stone-200/80 p-4">
              <span className="w-10 h-10 rounded-2xl bg-[#fbeee0] flex items-center justify-center"><Icon className="w-5 h-5 text-[#b5652b]" /></span>
              <p className="mt-3 font-extrabold text-sm text-gray-900">{title}</p>
              <p className="mt-1 text-xs text-stone-500 leading-relaxed">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function FindRide() {
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [when, setWhen] = useState(localNow);
  const [seats, setSeats] = useState(1);
  const [flex, setFlex] = useState(60);
  const [searched, setSearched] = useState(null);
  const [selected, setSelected] = useState(null);
  const [booking, setBooking] = useState(null);
  const [requestOpen, setRequestOpen] = useState(false);

  const search = useQuery({
    queryKey: ['taxi', 'search', searched],
    queryFn: () => taxiApi.search({ ...searched }),
    enabled: Boolean(searched),
  });
  const results = search.data?.results ?? [];
  const active = results.find((r) => r.journey.id === selected) || results[0] || null;

  const routes = useMemo(() => results.map((r) => ({ id: r.journey.id, coords: r.journey.route, highlighted: r.journey.id === active?.journey.id })), [results, active]);
  const points = useMemo(() => [
    ...(from ? [{ ...from, emoji: 'A', color: '#2b1206', label: 'Your pickup' }] : []),
    ...(to ? [{ ...to, emoji: 'B', color: '#b5652b', label: 'Your destination' }] : []),
    ...(active?.suggested_pickup ? [{ lat: active.suggested_pickup.latitude, lng: active.suggested_pickup.longitude, emoji: '●', color: '#15803d', label: 'Meet the driver here' }] : []),
  ], [from, to, active]);

  const submit = (event) => {
    event.preventDefault();
    if (!from || !to) return;
    setSelected(null);
    setSearched({ from, to, at: new Date(when).toISOString(), seats, timeFlexMinutes: flex });
  };

  return (
    <TaxiShell
      hero={(
        <TaxiHero intro="Drivers already going your way share their free seats. You see the driver, the car, the pickup point and the price before you ask.">
          <HeroActions>
            <button type="button" onClick={() => document.getElementById('find-ride')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className={heroButton.main}><Search className="w-4 h-4" /> Find a ride</button>
            <Link to="/taxi/drive" className={heroButton.light}><CarFront className="w-4 h-4" /> Offer a ride</Link>
            <Link to="/taxi/bookings" className={heroButton.light}><Route className="w-4 h-4" /> My rides</Link>
          </HeroActions>
        </TaxiHero>
      )}
      title="Find a ride"
      subtitle="Pick where from, where to and when."
    >
      <div className="grid lg:grid-cols-[minmax(0,420px)_1fr] gap-5">
        <div className="space-y-4">
          <form id="find-ride" onSubmit={submit} className="scroll-mt-24 rounded-3xl bg-white border border-stone-200 p-4 space-y-3">
            <PlaceField label="From" value={from} onChange={setFrom} placeholder="Where are you?" allowMyLocation />
            <div className="flex justify-center -my-1">
              <button type="button" aria-label="Swap from and to" onClick={() => { setFrom(to); setTo(from); }} className="w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center text-stone-600 hover:bg-stone-200">
                <ArrowDownUp className="w-4 h-4" />
              </button>
            </div>
            <PlaceField label="To" value={to} onChange={setTo} placeholder="Where are you going?" />
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-bold text-stone-500 mb-1">When</span>
                <input type="datetime-local" value={when} min={localNow()} onChange={(e) => setWhen(e.target.value)} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-stone-500 mb-1">Seats</span>
                <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'seat' : 'seats'}</option>)}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="block text-xs font-bold text-stone-500 mb-1">How flexible is your time?</span>
              <select value={flex} onChange={(e) => setFlex(Number(e.target.value))} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
                <option value={30}>Within 30 minutes</option>
                <option value={60}>Within an hour</option>
                <option value={120}>Within 2 hours</option>
                <option value={240}>Within 4 hours</option>
              </select>
            </label>
            <button type="submit" disabled={!from || !to || search.isFetching} className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">
              <Search className="w-4 h-4" /> {search.isFetching ? 'Searching…' : 'Find rides'}
            </button>
          </form>

          {searched && (
            <div className="space-y-3" aria-live="polite">
              {search.isError ? (
                <EmptyState title="Search failed" message={search.error?.message} />
              ) : search.isPending ? (
                Array.from({ length: 3 }, (_, i) => <div key={i} className="h-36 rounded-3xl bg-stone-100 animate-pulse" />)
              ) : results.length === 0 ? (
                <div className="rounded-3xl bg-white border border-stone-200 p-5">
                  <p className="font-extrabold text-gray-900">No driver is going your way yet</p>
                  <p className="mt-1 text-sm text-stone-500">Post a ride request: drivers on your route are told and can offer you a seat.</p>
                  <button type="button" onClick={() => setRequestOpen(true)} className="mt-3 px-4 py-2.5 rounded-xl bg-[#b5652b] text-white font-bold text-sm">Post a ride request</button>
                </div>
              ) : (
                <>
                  <p className="text-sm font-bold text-stone-500">{results.length} {results.length === 1 ? 'ride' : 'rides'} on your route</p>
                  {results.map((r) => (
                    <ResultCard key={r.journey.id} result={r} seats={searched.seats} selected={r.journey.id === active?.journey.id} onSelect={() => setSelected(r.journey.id)} onBook={() => setBooking(r)} />
                  ))}
                  <button type="button" onClick={() => setRequestOpen(true)} className="text-sm font-bold text-[#b5652b]">None of these? Post a ride request</button>
                </>
              )}
            </div>
          )}
        </div>
        <TaxiRouteMap routes={routes} points={points} className="h-[360px] lg:h-[640px] lg:sticky lg:top-24" fitKey={`${active?.journey.id}-${from?.lat}-${to?.lat}`} />
      </div>
      {booking && <RequestSeatModal result={booking} seats={searched.seats} from={from} to={to} onClose={() => setBooking(null)} />}
      {requestOpen && <RideRequestModal from={from} to={to} when={when} flex={flex} seats={seats} onClose={() => setRequestOpen(false)} />}
    </TaxiShell>
  );
}

function ResultCard({ result, seats, selected, onSelect, onBook }) {
  const j = result.journey;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === 'Enter' && onSelect()}
      className={`rounded-3xl bg-white border p-4 cursor-pointer transition ${selected ? 'border-[#b5652b] ring-2 ring-[#b5652b]/20' : 'border-stone-200 hover:border-stone-300'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <DriverBadge driver={j.driver} />
        <div className="text-right">
          <p className="font-black text-[#2b1206]">{rwf(j.contribution_rwf * seats)}</p>
          <p className="text-[11px] text-stone-500">{seats > 1 ? `${rwf(j.contribution_rwf)} a seat` : 'per seat'}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-stone-600">
        <p className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> At your pickup {new Date(result.driver_at_pickup).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
        <p className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {j.seats_available} {j.seats_available === 1 ? 'seat' : 'seats'} left</p>
        <p className="flex items-center gap-1.5 col-span-2"><Route className="w-3.5 h-3.5" /> {j.origin.address || 'Start'} → {j.destination.address || 'Destination'}</p>
        {result.walk_to_pickup_m > 0 && <p className="flex items-center gap-1.5"><Footprints className="w-3.5 h-3.5" /> Walk {formatMeters(result.walk_to_pickup_m)} to meet</p>}
        {result.detour_m > 0 && <p className="flex items-center gap-1.5">Detour for the driver: {formatMeters(result.detour_m)}</p>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-[11px] text-stone-400">Leaves {timeText(j.departure_at)} · {formatDuration(j.route_duration_s)} trip</p>
        <button type="button" onClick={(e) => { e.stopPropagation(); onBook(); }} className="px-4 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs">Request a seat</button>
      </div>
    </div>
  );
}

function RequestSeatModal({ result, seats, from, to, onClose }) {
  const navigate = useNavigate();
  const { isAuthenticated, openAuthModal } = useAuth();
  const toast = useToast();
  const [useSuggested, setUseSuggested] = useState(Boolean(result.walk_to_pickup_m));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const j = result.journey;
  const pickup = useSuggested && result.suggested_pickup ? result.suggested_pickup : { ...toApiPlace(from), label: from.address };
  const dropoff = result.walk_from_dropoff_m && result.suggested_dropoff ? result.suggested_dropoff : { ...toApiPlace(to), label: to.address };

  const send = async () => {
    if (!isAuthenticated) return openAuthModal();
    setBusy(true);
    try {
      const booking = await taxiApi.requestSeats(j.id, { seats, pickup, dropoff, message });
      toast.success('Seat requested. The driver will answer soon.');
      navigate(`/taxi/bookings/${booking.id}`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-label="Request a seat" className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3">
          <h2 className="font-extrabold text-lg text-gray-900">Request {seats} {seats === 1 ? 'seat' : 'seats'}</h2>
          <DriverBadge driver={j.driver} />
          <dl className="text-sm space-y-1.5">
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Pickup</dt><dd className="font-bold text-right">{pickup.label || 'Your point'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Drop-off</dt><dd className="font-bold text-right">{dropoff.label || 'Your point'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Driver at your pickup</dt><dd className="font-bold">{timeText(result.driver_at_pickup)}</dd></div>
            <div className="flex justify-between gap-3 border-t border-stone-100 pt-2"><dt className="font-bold">You contribute</dt><dd className="font-black text-[#2b1206]">{rwf(j.contribution_rwf * seats)}</dd></div>
          </dl>
          {result.suggested_pickup && result.walk_to_pickup_m > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={useSuggested} onChange={(e) => setUseSuggested(e.target.checked)} />
              Meet the driver at {result.suggested_pickup.label} ({formatMeters(result.walk_to_pickup_m)} walk)
            </label>
          )}
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} rows={2} placeholder="A message for the driver (optional)" className="w-full rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
          <p className="text-xs text-stone-500">The amount is agreed now. Your seat is kept once the driver accepts and you confirm.</p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
            <button type="button" disabled={busy} onClick={send} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-60">{busy ? 'Sending…' : 'Send request'}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

function RideRequestModal({ from, to, when, flex, seats, onClose }) {
  const navigate = useNavigate();
  const { isAuthenticated, openAuthModal } = useAuth();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const at = new Date(when).getTime();

  const send = async () => {
    if (!isAuthenticated) return openAuthModal();
    if (!from || !to) return toast.error('Choose where from and where to first.');
    setBusy(true);
    try {
      await taxiApi.createRideRequest({
        origin: toApiPlace(from),
        destination: toApiPlace(to),
        earliest_at: new Date(Math.max(Date.now(), at - flex * 60000)).toISOString(),
        latest_at: new Date(at + flex * 60000).toISOString(),
        seats,
        note,
      });
      toast.success('Ride request posted. Drivers going your way will be told.');
      navigate('/taxi/bookings');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-label="Post a ride request" className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3">
          <h2 className="font-extrabold text-lg text-gray-900">Post a ride request</h2>
          <p className="text-sm text-stone-600">{from?.address || 'From'} → {to?.address || 'To'}, {seats} {seats === 1 ? 'seat' : 'seats'}, around {new Date(at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="A note for drivers (optional)" className="w-full rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
            <button type="button" disabled={busy} onClick={send} className="px-4 py-2.5 rounded-xl bg-[#b5652b] text-white font-bold text-sm disabled:opacity-60">{busy ? 'Posting…' : 'Post request'}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
