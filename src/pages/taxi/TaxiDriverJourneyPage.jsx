import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MapPin, MessageCircle, Navigation, Star } from 'lucide-react';
import { ChatPanel, RateDialog } from '../../components/taxi/TaxiTrust';
import TaxiShell, { SignInFirst, rwf, timeText } from '../../components/taxi/TaxiShell';
import TaxiRouteMap from '../../components/taxi/TaxiRouteMap';
import { ErrorState } from '../../components/common/EmptyState';
import { formatMeters, taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';

const LABEL = {
  accept: 'Accept',
  decline: 'Decline',
  cancel: 'Cancel seat',
  suggest_pickup: 'Suggest pickup',
  arriving: "I'm on my way",
  pick_up: 'Picked up (code)',
  drop_off: 'Dropped off',
  no_show: 'No-show',
  rate: 'Rate passenger',
  dispute: 'Something went wrong',
};
const PAY = { paid: 'paid by mobile money', pending: 'mobile money pending', failed: 'mobile money failed', unpaid: 'pays cash', refunded: 'refunded', partly_refunded: 'partly refunded' };

/** The driver's journey: route and stops on the map, seat requests to answer, passengers waiting on the route. */
export default function TaxiDriverJourneyPage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell>
      <Link to="/taxi/drive" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d] mb-3"><ArrowLeft className="w-4 h-4" /> My journeys</Link>
      {isAuthenticated ? <Journey /> : <SignInFirst message="Sign in to see your journey." />}
    </TaxiShell>
  );
}

function Journey() {
  const { journeyId } = useParams();
  const toast = useToast();
  const client = useQueryClient();
  const [busy, setBusy] = useState('');
  const [picking, setPicking] = useState(null); // booking id waiting for a map tap
  const [chatFor, setChatFor] = useState(null);
  const [rating, setRating] = useState(null);
  const { data: j, error, refetch, isPending } = useQuery({ queryKey: ['taxi', 'journey', journeyId], queryFn: () => taxiApi.journey(journeyId), refetchInterval: 15000 });
  const waiting = useQuery({ queryKey: ['taxi', 'journey', journeyId, 'requests'], queryFn: () => taxiApi.journeyRideRequests(journeyId), enabled: j?.status === 'published', refetchInterval: 30000 });

  const routes = useMemo(() => (j ? [{ id: j.id, coords: j.route, highlighted: true }] : []), [j]);
  const points = useMemo(() => (j ? [
    { lat: j.origin.latitude, lng: j.origin.longitude, emoji: 'A', color: '#2b1206', label: 'Start' },
    { lat: j.destination.latitude, lng: j.destination.longitude, emoji: 'B', color: '#b5652b', label: 'Destination' },
    ...(j.bookings || []).filter((b) => ['requested', 'accepted', 'confirmed'].includes(b.status)).map((b) => ({ lat: b.pickup.latitude, lng: b.pickup.longitude, emoji: '●', color: b.status === 'requested' ? '#d97706' : '#15803d', label: `${b.passenger?.name || 'Passenger'}: pickup` })),
  ] : []), [j]);

  // While the trip is on, the driver's position goes to their passengers (this page open).
  const tripOn = j?.status === 'in_progress';
  useEffect(() => {
    if (!tripOn || !navigator.geolocation) return undefined;
    let last = 0;
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - last < 15000) return;
        last = Date.now();
        taxiApi.sendLocation(j.id, { lat: pos.coords.latitude, lng: pos.coords.longitude }).catch(() => null);
      },
      () => null,
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [tripOn, j?.id]);

  if (error) return <ErrorState message={error.message} onRetry={refetch} />;
  if (isPending) return <div className="h-64 rounded-3xl bg-stone-100 animate-pulse" />;

  const run = async (key, fn, done) => {
    setBusy(key);
    try {
      await fn();
      if (done) toast.success(done);
      client.invalidateQueries({ queryKey: ['taxi'] });
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const bookingAction = (b, action) => {
    if (action === 'suggest_pickup') {
      setPicking(b.id);
      toast.info?.('Tap the map where you suggest meeting.');
      return;
    }
    if (action === 'rate') return setRating(b.id);
    if (action === 'pick_up') {
      const code = window.prompt(`Ask ${b.passenger?.name || 'the passenger'} for their 4-digit pickup code`);
      if (!code) return;
      run(`${b.id}-pick_up`, () => taxiApi.pickUp(b.id, code), 'Passenger on board.');
      return;
    }
    if (action === 'dispute') {
      const reason = window.prompt('What went wrong? KitchenLink will look at it (at least 10 characters).');
      if (!reason) return;
      run(`${b.id}-dispute`, () => taxiApi.dispute(b.id, reason), 'Dispute sent.');
      return;
    }
    const path = { arriving: 'arriving', drop_off: 'drop-off', no_show: 'no-show' }[action];
    if (path) {
      if (action === 'no_show' && !window.confirm('Mark this passenger as a no-show? They can dispute it.')) return;
      run(`${b.id}-${action}`, () => taxiApi.bookingAction(b.id, path, {}), action === 'drop_off' ? 'Ride complete.' : 'Done.');
      return;
    }
    const needsReason = ['decline', 'cancel'].includes(action);
    const reason = needsReason ? window.prompt('Tell the passenger why (optional)') : '';
    if (reason === null) return;
    run(`${b.id}-${action}`, () => taxiApi.bookingAction(b.id, action, needsReason ? { reason } : {}), action === 'accept' ? 'Seat accepted: the passenger confirms next.' : 'Done.');
  };

  const onPick = (point) => {
    if (!picking) return;
    const label = window.prompt('Name this meeting point (e.g. "Petrol station")') || 'Suggested pickup point';
    const id = picking;
    setPicking(null);
    run(`${id}-suggest`, () => taxiApi.bookingAction(id, 'suggest-pickup', { latitude: point.lat, longitude: point.lng, label }), 'Suggestion sent to the passenger.');
  };

  const cancelJourney = () => {
    const reason = window.prompt('Why are you cancelling? Your passengers are told.');
    if (reason === null) return;
    run('cancel', () => taxiApi.cancelJourney(j.id, reason), 'Journey cancelled.');
  };

  const active = (j.bookings || []).filter((b) => ['requested', 'accepted', 'confirmed'].includes(b.status));
  const ended = (j.bookings || []).filter((b) => !['requested', 'accepted', 'confirmed'].includes(b.status));

  return (
    <div className="grid lg:grid-cols-[minmax(0,440px)_1fr] gap-5">
      <div className="space-y-4">
        <div className="rounded-3xl bg-white border border-stone-200 p-5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-stone-500">{j.reference}</p>
            <span className="rounded-full bg-[#fbeee0] px-2.5 py-1 text-[11px] font-black text-[#6d391d]">{j.status}</span>
          </div>
          <p className="font-extrabold text-gray-900">{j.origin.address || 'Start'} → {j.destination.address || 'Destination'}</p>
          <p className="text-sm text-stone-600">{timeText(j.departure_at)} · {formatMeters(j.route_distance_m)} · {j.seats_available}/{j.seats_total} seats free · {rwf(j.contribution_rwf)} a seat</p>
          <p className="text-xs text-stone-500">Detour left for pickups: {formatMeters(j.detour_left_m)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {j.allowed_actions.includes('publish') && <button type="button" disabled={Boolean(busy)} onClick={() => run('publish', () => taxiApi.publishJourney(j.id), 'Journey published.')} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm">Publish</button>}
            {j.status === 'published' && <button type="button" disabled={Boolean(busy)} onClick={() => run('start', () => taxiApi.startJourney(j.id), 'Journey started: your passengers can follow you.')} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm"><Navigation className="w-4 h-4" /> Start journey</button>}
            {j.status === 'in_progress' && <button type="button" disabled={Boolean(busy)} onClick={() => window.confirm('Finish the journey? Everyone on board is dropped off.') && run('complete', () => taxiApi.completeJourney(j.id), 'Journey complete.')} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm">Finish journey</button>}
            {j.allowed_actions.includes('cancel') && <button type="button" disabled={Boolean(busy)} onClick={cancelJourney} className="px-4 py-2.5 rounded-xl bg-red-50 text-red-700 font-bold text-sm">Cancel journey</button>}
          </div>
          {tripOn && <p className="text-xs text-emerald-700">Sharing your position with your passengers while this page is open.</p>}
        </div>

        <section className="space-y-2">
          <h2 className="font-extrabold text-gray-900">Passengers</h2>
          {picking && <p className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex gap-2"><MapPin className="w-4 h-4" /> Tap the map where you suggest meeting. <button type="button" className="font-bold underline" onClick={() => setPicking(null)}>Cancel</button></p>}
          {active.length === 0 ? <p className="text-sm text-stone-500">No seat requests yet.</p> : active.map((b) => (
            <div key={b.id} className="rounded-3xl bg-white border border-stone-200 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-sm text-gray-900 flex items-center gap-1">
                  {b.passenger?.name || 'Passenger'}
                  {b.passenger?.rating != null && <span className="inline-flex items-center text-xs text-stone-500"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{b.passenger.rating}</span>}
                  · {b.seats} {b.seats === 1 ? 'seat' : 'seats'} · {rwf(b.contribution_rwf)}
                </p>
                <span className="text-[11px] font-black text-[#6d391d]">{b.status_label}</span>
              </div>
              <p className="text-xs text-stone-600">Pickup: {b.pickup.label || 'their point'} · Drop-off: {b.dropoff.label || 'their point'}{b.detour_m ? ` · detour ${formatMeters(b.detour_m)}` : ''}</p>
              {b.suggested_pickup && <p className="text-xs text-emerald-700">You suggested: {b.suggested_pickup.label}</p>}
              {b.payment_method && <p className="text-xs text-stone-500">Payment: {PAY[b.payment_status] || b.payment_status}{b.driver_earning_rwf ? ` · you get ${rwf(b.driver_earning_rwf)}` : ''}</p>}
              {b.history[0]?.note && b.history[0].by === 'passenger' && <p className="text-xs text-stone-500">“{b.history[0].note}”</p>}
              <div className="flex flex-wrap gap-2">
                {b.can_message && <button type="button" onClick={() => setChatFor(chatFor === b.id ? null : b.id)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-stone-100"><MessageCircle className="w-3.5 h-3.5" /> Messages</button>}
                {b.allowed_actions.map((action) => (
                  <button key={action} type="button" disabled={Boolean(busy)} onClick={() => bookingAction(b, action)} className={`px-3 py-2 rounded-xl text-xs font-bold ${action === 'accept' ? 'bg-[#2b1206] text-white' : action === 'cancel' || action === 'decline' ? 'bg-red-50 text-red-700' : 'bg-stone-100'}`}>
                    {busy === `${b.id}-${action}` ? '…' : LABEL[action]}
                  </button>
                ))}
              </div>
              {chatFor === b.id && <ChatPanel bookingId={b.id} title={`Messages with ${b.passenger?.name || 'your passenger'}`} />}
            </div>
          ))}
          {ended.filter((b) => b.allowed_actions.length).map((b) => (
            <div key={b.id} className="rounded-3xl bg-white border border-stone-200 p-4 flex items-center justify-between gap-2">
              <p className="text-sm text-gray-900">{b.passenger?.name || 'Passenger'} · {b.status_label}{b.driver_earning_rwf ? ` · you got ${rwf(b.driver_earning_rwf)}` : ''}</p>
              <div className="flex gap-2">
                {b.allowed_actions.map((action) => (
                  <button key={action} type="button" disabled={Boolean(busy)} onClick={() => bookingAction(b, action)} className="px-3 py-2 rounded-xl text-xs font-bold bg-stone-100">{LABEL[action]}</button>
                ))}
              </div>
            </div>
          ))}
          {ended.length > 0 && <p className="text-xs text-stone-400">{ended.length} ended request{ended.length === 1 ? '' : 's'} (declined, cancelled or expired).</p>}
        </section>

        {j.status === 'published' && (
          <section className="space-y-2">
            <h2 className="font-extrabold text-gray-900">Passengers waiting on your route</h2>
            {(waiting.data?.requests ?? []).length === 0 ? <p className="text-sm text-stone-500">Nobody right now. We tell you when someone posts a request that fits.</p>
              : waiting.data.requests.map((r) => (
                <div key={r.id} className="rounded-3xl bg-white border border-stone-200 p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 text-sm">
                    <p className="font-bold text-gray-900 truncate">{r.passenger.name}: {r.origin.address || 'From'} → {r.destination.address || 'To'}</p>
                    <p className="text-xs text-stone-500">{r.seats} {r.seats === 1 ? 'seat' : 'seats'} · {rwf(r.contribution_rwf)} · you reach them {new Date(r.driver_at_pickup).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{r.detour_m ? ` · detour ${formatMeters(r.detour_m)}` : ''}</p>
                  </div>
                  <button type="button" disabled={Boolean(busy)} onClick={() => run(`offer-${r.id}`, () => taxiApi.offerSeats(j.id, r.id), 'Seat offered: the passenger confirms next.')} className="px-3 py-2 rounded-xl bg-[#b5652b] text-white text-xs font-bold flex-shrink-0">Offer a seat</button>
                </div>
              ))}
          </section>
        )}
      </div>
      <TaxiRouteMap routes={routes} points={points} onPick={picking ? onPick : undefined} className="h-[360px] lg:h-[620px] lg:sticky lg:top-24" fitKey={j.id} />
      {rating && <RateDialog who="passenger" onClose={() => setRating(null)} onSubmit={(stars, comment) => run('rate', () => taxiApi.rate(rating, stars, comment), 'Thank you for rating.')} />}
    </div>
  );
}
