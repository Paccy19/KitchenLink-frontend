import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import TaxiShell, { SignInFirst, rwf } from '../../components/taxi/TaxiShell';
import TaxiRouteMap from '../../components/taxi/TaxiRouteMap';
import PlaceField from '../../components/taxi/PlaceField';
import { formatDuration, formatMeters, taxiApi, toApiPlace } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';

const localIn = (minutes) => {
  const d = new Date(Date.now() + minutes * 60000 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

/** Publish a journey: where from and to (the road route is drawn), when, seats, price, detour, stops. */
export default function TaxiJourneyFormPage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell title="Publish a journey" subtitle="Passengers on your route see it and can ask for a seat. You decide who rides with you.">
      <Link to="/taxi/drive" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d] mb-3"><ArrowLeft className="w-4 h-4" /> My journeys</Link>
      {isAuthenticated ? <JourneyForm /> : <SignInFirst message="Sign in to publish a journey." />}
    </TaxiShell>
  );
}

function JourneyForm() {
  const navigate = useNavigate();
  const toast = useToast();
  const [origin, setOrigin] = useState(null);
  const [destination, setDestination] = useState(null);
  const [leaveNow, setLeaveNow] = useState(false);
  const [when, setWhen] = useState(() => localIn(60));
  const [seats, setSeats] = useState(3);
  const [price, setPrice] = useState(1500);
  const [detour, setDetour] = useState(2000);
  const [notes, setNotes] = useState('');
  const [stops, setStops] = useState([]);
  const [route, setRoute] = useState(null);
  const [routeError, setRouteError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRoute(null);
    setRouteError('');
    if (!origin || !destination) return;
    let alive = true;
    taxiApi.previewRoute(origin, destination)
      .then((r) => alive && setRoute(r))
      .catch((e) => alive && setRouteError(e.message));
    return () => {
      alive = false;
    };
  }, [origin, destination]);

  const routes = useMemo(() => (route ? [{ id: 'new', coords: route.route, highlighted: true }] : []), [route]);
  const points = useMemo(() => [
    ...(origin ? [{ ...origin, emoji: 'A', color: '#2b1206', label: 'Start' }] : []),
    ...(destination ? [{ ...destination, emoji: 'B', color: '#b5652b', label: 'Destination' }] : []),
    ...stops.filter(Boolean).map((s) => ({ ...s, emoji: '●', color: '#15803d', label: s.address })),
  ], [origin, destination, stops]);

  const submit = async (publish) => {
    if (!origin || !destination) return toast.error('Choose where you start and where you are going.');
    setBusy(true);
    try {
      const journey = await taxiApi.createJourney({
        origin: toApiPlace(origin),
        destination: toApiPlace(destination),
        ...(leaveNow ? { leave_now: true } : { departure_at: new Date(when).toISOString() }),
        seats: Number(seats),
        contribution_rwf: Number(price),
        max_detour_m: Number(detour),
        pickup_points: stops.filter(Boolean).map((s) => ({ latitude: s.lat, longitude: s.lng, label: s.address })),
        notes,
        publish,
      });
      toast.success(publish ? 'Journey published.' : 'Saved as a draft.');
      navigate(`/taxi/drive/journeys/${journey.id}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,440px)_1fr] gap-5">
      <div className="rounded-3xl bg-white border border-stone-200 p-4 space-y-3">
        <PlaceField label="Starting from" value={origin} onChange={setOrigin} allowMyLocation />
        <PlaceField label="Going to" value={destination} onChange={setDestination} />
        {route && <p className="text-xs text-stone-500">{formatMeters(route.distance_m)} by road · about {formatDuration(route.duration_s)}{route.source === 'straight' ? ' (estimated: no road route found)' : ''}</p>}
        {routeError && <p className="text-xs text-red-600">{routeError}</p>}
        <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={leaveNow} onChange={(e) => setLeaveNow(e.target.checked)} /> I am leaving now</label>
        {!leaveNow && (
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Departure</span>
            <input type="datetime-local" value={when} min={localIn(0)} onChange={(e) => setWhen(e.target.value)} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Free seats</span>
            <input type="number" min={1} max={8} value={seats} onChange={(e) => setSeats(e.target.value)} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Contribution a seat (RWF)</span>
            <input type="number" min={0} step={100} value={price} onChange={(e) => setPrice(e.target.value)} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
          </label>
        </div>
        <label className="block">
          <span className="block text-xs font-bold text-stone-500 mb-1">Most extra distance you accept for pickups: {formatMeters(detour)}</span>
          <input type="range" min={0} max={10000} step={500} value={detour} onChange={(e) => setDetour(Number(e.target.value))} className="w-full" />
        </label>
        <div>
          <p className="text-xs font-bold text-stone-500 mb-1">Places you can pick people up (optional)</p>
          <div className="space-y-2">
            {stops.map((s, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-1"><PlaceField label={`Pickup point ${i + 1}`} value={s} onChange={(v) => setStops((list) => list.map((x, k) => (k === i ? v : x)))} /></div>
                <button type="button" aria-label="Remove" onClick={() => setStops((list) => list.filter((_, k) => k !== i))} className="mb-2 text-stone-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
            {stops.length < 5 && <button type="button" onClick={() => setStops((list) => [...list, null])} className="inline-flex items-center gap-1 text-sm font-bold text-[#b5652b]"><Plus className="w-4 h-4" /> Add a pickup point</button>}
          </div>
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="Notes for passengers (luggage, music, stops…)" className="w-full rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
        <p className="text-sm text-stone-600">A passenger pays <span className="font-black text-[#2b1206]">{rwf(price)}</span> a seat.</p>
        <div className="flex gap-2">
          <button type="button" disabled={busy || !route} onClick={() => submit(true)} className="flex-1 py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Publish'}</button>
          <button type="button" disabled={busy || !route} onClick={() => submit(false)} className="px-4 py-3 rounded-2xl bg-stone-100 font-bold text-sm disabled:opacity-50">Save draft</button>
        </div>
      </div>
      <TaxiRouteMap routes={routes} points={points} className="h-[360px] lg:h-[620px] lg:sticky lg:top-24" fitKey={`${origin?.lat}-${destination?.lat}`} />
    </div>
  );
}
