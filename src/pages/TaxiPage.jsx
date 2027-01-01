import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, MapPinned, Route, Search, ShieldCheck, ShoppingBasket, Smartphone, Users, UtensilsCrossed } from 'lucide-react';
import ServiceSwitcher from '../components/home/ServiceSwitcher';
import ServiceSearch from '../components/search/ServiceSearch';
import ServiceHero, { HeroActions, heroButton } from '../components/home/ServiceHero';
import TaxiShell, { DriverBadge, rwf, timeText } from '../components/taxi/TaxiShell';
import { CategoryPicker, useTaxiCategory } from '../components/taxi/taxiCategories';
import HireFinder from '../components/taxi/HireFinder';
import TaxiRouteMap from '../components/taxi/TaxiRouteMap';
import PlaceField from '../components/taxi/PlaceField';
import ModalPortal from '../components/common/ModalPortal';
import EmptyState from '../components/common/EmptyState';
import { fetchHomeServices } from '../api/endpoints';
import { formatDuration, formatMeters, taxiApi } from '../api/taxiApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';

const STEPS = [
  { icon: Route, title: 'Drivers post their rides', text: 'People already driving somewhere offer their free seats.' },
  { icon: MapPinned, title: 'Pick a ride going your way', text: 'Every upcoming ride is listed: where it goes, when it leaves, the driver and the car.' },
  { icon: Smartphone, title: 'Pay in the app', text: 'The price is set by distance, like delivery. Pay by Mobile Money and your seat is booked.' },
  { icon: ShieldCheck, title: 'Verified drivers', text: 'Every driver and car is checked by KitchenLink before they can take passengers.' },
];

/**
 * TAXI. Until the service opens it says so; once open it lists every
 * upcoming ride with a free seat (where it goes, when, the driver, the price),
 * the selected one drawn on the map. Pick one, pay in the app, booked.
 */
export default function TaxiPage() {
  const { data } = useQuery({ queryKey: ['home', 'services'], queryFn: fetchHomeServices, staleTime: 60 * 1000 });
  const taxi = (data?.services ?? []).find((service) => service.code === 'taxi');
  if (!taxi?.available) return <ComingSoon />;
  return <FindRide />;
}

const HERO_WORDS = {
  ride: { question: 'Going somewhere?', answer: 'Share a ride' },
  taxi: { question: 'Need a car?', answer: 'Get a taxi' },
  move: { question: 'Moving house?', answer: 'Move in or out' },
};

/** TAXI's hero: the question for the chosen category, the driver photo in the arch. */
function TaxiHero({ intro, soon = false, service = 'ride', children }) {
  const words = HERO_WORDS[service] || HERO_WORDS.ride;
  return (
    <ServiceHero
      label="Taxi"
      tone="night"
      service="taxi"
      question={words.question}
      answer={words.answer}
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
      <ServiceSearch service="taxi" label="Search in Taxi" placeholder="Search in Taxi: a place, a ride, a vehicle…" className="mt-4 w-full max-w-lg" panelHeight="max-h-[340px]" />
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

const INTRO = {
  ride: 'Drivers going somewhere share their free seats. Pick a ride going your way, pay in the app, and you are booked.',
  taxi: 'A car just for you. Say where you are and where you are going, pick a driver near you and pay in the app.',
  move: 'Moving your things? Choose a rifani, a pickup or a truck, pick one near you and pay in the app.',
};
const TITLE = {
  ride: ['Rides going somewhere', 'Every upcoming ride with a free seat, soonest first.'],
  taxi: ['Find a taxi', 'The price is set by distance: from your pickup to your drop-off.'],
  move: ['Find a vehicle for your move', 'The price is set by distance and the vehicle you choose.'],
};

/** Find: Taxi, Ride or Move in/out, chosen in the hero. */
function FindRide() {
  const { service, kind } = useTaxiCategory();
  const toList = () => setTimeout(() => document.getElementById('rides')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  return (
    <TaxiShell
      hero={(
        <TaxiHero service={service} intro={INTRO[service]}>
          <CategoryPicker onPicked={toList} />
        </TaxiHero>
      )}
      title={TITLE[service][0]}
      subtitle={TITLE[service][1]}
    >
      {service === 'ride' ? <RideList /> : <HireFinder key={`${service}-${kind}`} service={service} kind={service === 'move' ? kind : 'car'} />}
    </TaxiShell>
  );
}

/** RIDE: every upcoming ride with a free seat (drivers post them); book a seat. */
function RideList() {
  // ?q= (from a search's "See all") starts the list on that place.
  const startQ = () => new URLSearchParams(window.location.search).get('q')?.trim() || '';
  const [q, setQ] = useState(startQ);
  const [search, setSearch] = useState(startQ);
  const [selected, setSelected] = useState(null);
  const [booking, setBooking] = useState(null);
  const list = useQuery({ queryKey: ['taxi', 'rides', search], queryFn: () => taxiApi.rides(search), refetchInterval: 30000 });
  const rides = list.data?.rides ?? [];
  const active = rides.find((r) => r.id === selected) || rides[0] || null;
  const routes = useMemo(() => (active ? [{ id: active.id, coords: active.route, highlighted: true }] : []), [active]);
  const points = useMemo(() => (active ? [
    { lat: active.origin.latitude, lng: active.origin.longitude, emoji: 'A', color: '#2b1206', label: active.origin.address || 'Start' },
    { lat: active.destination.latitude, lng: active.destination.longitude, emoji: 'B', color: '#b5652b', label: active.destination.address || 'Destination' },
  ] : []), [active]);

  return (
    <>
      <div className="grid lg:grid-cols-[minmax(0,440px)_1fr] gap-5">
        <div id="rides" className="scroll-mt-24 space-y-3">
          <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); setSelected(null); }} className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Where are you going? (e.g. Remera)" aria-label="Where are you going?" className="flex-1 rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm" />
            <button type="submit" className="px-4 rounded-2xl bg-[#2b1206] text-white font-bold text-sm"><Search className="w-4 h-4" /></button>
          </form>
          {search && <button type="button" onClick={() => { setQ(''); setSearch(''); }} className="text-xs font-bold text-[#b5652b]">Show all rides</button>}
          <div className="space-y-3" aria-live="polite">
            {list.isError ? (
              <EmptyState title="Could not load the rides" message={list.error?.message} />
            ) : list.isPending ? (
              Array.from({ length: 3 }, (_, i) => <div key={i} className="h-36 rounded-3xl bg-stone-100 animate-pulse" />)
            ) : rides.length === 0 ? (
              <div className="rounded-3xl bg-white border border-stone-200 p-5">
                <p className="font-extrabold text-gray-900">{search ? `No ride going to "${search}" right now` : 'No rides right now'}</p>
                <p className="mt-1 text-sm text-stone-500">New rides appear here as soon as drivers post them. Check again soon.</p>
              </div>
            ) : (
              rides.map((ride) => (
                <RideCard key={ride.id} ride={ride} selected={ride.id === active?.id} onSelect={() => setSelected(ride.id)} onBook={() => setBooking(ride)} />
              ))
            )}
          </div>
        </div>
        <TaxiRouteMap routes={routes} points={points} className="h-[360px] lg:h-[640px] lg:sticky lg:top-24" fitKey={active?.id || 'none'} />
      </div>
      {booking && <BookRideModal ride={booking} onClose={() => setBooking(null)} />}
    </>
  );
}

function RideCard({ ride, selected, onSelect, onBook }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === 'Enter' && onSelect()}
      className={`rounded-3xl bg-white border p-4 cursor-pointer transition ${selected ? 'border-[#b5652b] ring-2 ring-[#b5652b]/20' : 'border-stone-200 hover:border-stone-300'}`}
    >
      <p className="font-extrabold text-gray-900 flex items-center gap-1.5"><Route className="w-4 h-4 text-[#b5652b] flex-shrink-0" /> {ride.origin.address || 'Start'} → {ride.destination.address || 'Destination'}</p>
      <div className="mt-2 flex items-start justify-between gap-3">
        <DriverBadge driver={ride.driver} />
        <div className="text-right">
          <p className="font-black text-[#2b1206]">{ride.price_per_seat_rwf ? rwf(ride.price_per_seat_rwf) : '—'}</p>
          <p className="text-[11px] text-stone-500">a seat, the whole way</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-stone-600">
        <p className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Leaves {timeText(ride.departure_at)}</p>
        <p className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {ride.seats_available} {ride.seats_available === 1 ? 'seat' : 'seats'} left</p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-[11px] text-stone-400">{formatMeters(ride.route_distance_m)} · {formatDuration(ride.route_duration_s)}</p>
        <button type="button" onClick={(e) => { e.stopPropagation(); onBook(); }} className="px-4 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs">Book a seat</button>
      </div>
    </div>
  );
}

/**
 * Booking a ride: seats, where you get on and off (the ride's start and end
 * unless you choose places on its way), the server's price for that distance,
 * and the mobile money number. Paid, the seat is yours.
 */
function BookRideModal({ ride, onClose }) {
  const navigate = useNavigate();
  const { isAuthenticated, openAuthModal, user } = useAuth();
  const toast = useToast();
  const [seats, setSeats] = useState(1);
  const [otherPlaces, setOtherPlaces] = useState(false);
  const [pickup, setPickup] = useState(null);
  const [dropoff, setDropoff] = useState(null);
  const [phone, setPhone] = useState(user?.phone || '');
  const [busy, setBusy] = useState(false);
  const choice = { seats, pickup: otherPlaces ? pickup : null, dropoff: otherPlaces ? dropoff : null };
  const quote = useQuery({
    queryKey: ['taxi', 'quote', ride.id, seats, choice.pickup?.lat, choice.pickup?.lng, choice.dropoff?.lat, choice.dropoff?.lng],
    queryFn: () => taxiApi.quote(ride.id, choice),
    retry: false,
  });

  const book = async () => {
    if (!isAuthenticated) return openAuthModal();
    setBusy(true);
    try {
      const booking = await taxiApi.book(ride.id, { ...choice, phone });
      if (booking.payment_error) toast.error(booking.payment_error);
      else toast.success(booking.status === 'confirmed' ? 'Your seat is booked.' : 'Approve the payment on your phone.');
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
        <div role="dialog" aria-modal="true" aria-label="Book a seat" className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-5 space-y-3">
          <h2 className="font-extrabold text-lg text-gray-900">Book a seat</h2>
          <p className="text-sm font-bold text-stone-700">{ride.origin.address || 'Start'} → {ride.destination.address || 'Destination'}</p>
          <DriverBadge driver={ride.driver} />
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Seats</span>
            <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
              {Array.from({ length: Math.max(1, ride.seats_available) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? 'seat' : 'seats'}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={otherPlaces} onChange={(e) => setOtherPlaces(e.target.checked)} />
            I get on or off somewhere on the way
          </label>
          {otherPlaces && (
            <div className="space-y-2">
              <PlaceField label="Get on at" value={pickup} onChange={setPickup} placeholder={`Start: ${ride.origin.address || 'the start'}`} allowMyLocation />
              <PlaceField label="Get off at" value={dropoff} onChange={setDropoff} placeholder={`End: ${ride.destination.address || 'the end'}`} />
            </div>
          )}
          <dl className="text-sm space-y-1.5 rounded-2xl bg-[#faf6f2] p-3">
            {quote.isError ? (
              <p className="text-sm text-red-700">{quote.error.message}</p>
            ) : !quote.data ? (
              <p className="text-sm text-stone-500">Working out the price…</p>
            ) : (
              <>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Get on</dt><dd className="font-bold text-right">{quote.data.pickup.label || 'Your point'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Get off</dt><dd className="font-bold text-right">{quote.data.dropoff.label || 'Your point'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Driver there</dt><dd className="font-bold">{timeText(quote.data.driver_at_pickup)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Distance</dt><dd className="font-bold">{formatMeters(quote.data.distance_m)}</dd></div>
                <div className="flex justify-between gap-3 border-t border-stone-200 pt-2"><dt className="font-bold">You pay</dt><dd className="font-black text-[#2b1206]">{rwf(quote.data.total_rwf)}</dd></div>
              </>
            )}
          </dl>
          <p className="text-xs text-stone-500">The price is set by distance, like delivery. You pay in the app now; KitchenLink pays the driver after the ride, and refunds you if the driver cancels.</p>
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Mobile money number</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07XXXXXXXX" className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
          </label>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
            <button type="button" disabled={busy || !quote.data || phone.trim().length < 10} onClick={book} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">{busy ? 'Booking…' : quote.data ? `Pay ${rwf(quote.data.total_rwf)}` : 'Pay'}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
