import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Search } from 'lucide-react';
import { DriverBadge, rwf } from './TaxiShell';
import TaxiRouteMap from './TaxiRouteMap';
import PlaceField from './PlaceField';
import ModalPortal from '../common/ModalPortal';
import { formatDuration, formatMeters, taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../common/Toast';
import { MOVE_KINDS, findLabel } from './taxiCategories';

/**
 * TAXI and MOVE IN/OUT: where from and where to, then "Find" lists the
 * vehicles of that type available near the pickup with the server's price
 * (road km x the vehicle's price per km). Pick one, pay in the app: it is then
 * a ride like any other (My rides, tracking, call the driver, SOS).
 */
export default function HireFinder({ service, kind }) {
  const [pickup, setPickup] = useState(null);
  const [dropoff, setDropoff] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState(null);
  const plural = service === 'taxi' ? 'taxis' : (MOVE_KINDS.find((k) => k.id === kind)?.plural || 'vehicles').toLowerCase();

  const find = async (event) => {
    event?.preventDefault();
    if (!pickup || !dropoff) return setError('Choose where you are and where you are going.');
    setBusy(true);
    setError('');
    try {
      setResult(await taxiApi.hireVehicles({ service, kind, pickup, dropoff }));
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

  return (
    <div className="grid lg:grid-cols-[minmax(0,440px)_1fr] gap-5">
      <div id="rides" className="scroll-mt-24 space-y-3">
        <form onSubmit={find} className="rounded-3xl bg-white border border-stone-200 p-4 space-y-2">
          <PlaceField label="Pickup" value={pickup} onChange={(p) => { setPickup(p); setResult(null); }} placeholder="Where are you?" allowMyLocation />
          <PlaceField label={service === 'move' ? 'Deliver to' : 'Drop-off'} value={dropoff} onChange={(p) => { setDropoff(p); setResult(null); }} placeholder="Where are you going?" />
          <button type="submit" disabled={busy} className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-60">
            <Search className="w-4 h-4" /> {busy ? 'Looking…' : findLabel(service, kind)}
          </button>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </form>

        {result && (
          <div aria-live="polite" className="space-y-3">
            <div className="rounded-3xl bg-[#faf6f2] p-4 text-sm space-y-1">
              <div className="flex justify-between gap-3"><span className="text-stone-500">Distance</span><span className="font-bold">{formatMeters(result.distance_m)} · {formatDuration(result.duration_s)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-stone-500">{service === 'taxi' ? 'Car' : MOVE_KINDS.find((k) => k.id === kind)?.label}</span><span className="font-bold">{rwf(result.rate_per_km_rwf)} per km</span></div>
              <div className="flex justify-between gap-3 border-t border-stone-200 pt-2"><span className="font-bold">You pay</span><span className="font-black text-[#2b1206]">{rwf(result.total_rwf)}</span></div>
            </div>
            {result.vehicles.length === 0 ? (
              <div className="rounded-3xl bg-white border border-stone-200 p-5">
                <p className="font-extrabold text-gray-900">No {plural} available near you right now</p>
                <p className="mt-1 text-sm text-stone-500">Drivers appear here when they switch themselves available. Try again in a few minutes.</p>
              </div>
            ) : (
              <>
                <p className="text-sm font-bold text-stone-500">{result.vehicles.length} {result.vehicles.length === 1 ? 'vehicle' : plural} near you, nearest first</p>
                {result.vehicles.map((v) => (
                  <div key={v.driver.id} className="rounded-3xl bg-white border border-stone-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <DriverBadge driver={v.driver} />
                      <p className="font-black text-[#2b1206] whitespace-nowrap">{rwf(v.total_rwf)}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-xs text-stone-600"><Clock className="w-3.5 h-3.5" /> About {v.minutes_away} min away · {formatMeters(v.distance_to_pickup_m)}</p>
                      <button type="button" onClick={() => setChosen(v)} className="px-4 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs">{service === 'taxi' ? 'Take this taxi' : 'Hire'}</button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
      <TaxiRouteMap routes={routes} points={points} className="h-[360px] lg:h-[560px] lg:sticky lg:top-24" fitKey={result ? `${result.distance_m}-${points.length}` : `p${points.length}`} />
      {chosen && result && (
        <HireModal service={service} kind={kind} vehicle={chosen} result={result} pickup={pickup} dropoff={dropoff} onClose={() => setChosen(null)} onGone={() => { setChosen(null); find(); }} />
      )}
    </div>
  );
}

/** Confirm and pay: the mobile money number, then the booking page. */
function HireModal({ service, kind, vehicle, result, pickup, dropoff, onClose, onGone }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { isAuthenticated, openAuthModal, user } = useAuth();
  const [phone, setPhone] = useState(user?.phone || '');
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    if (!isAuthenticated) return openAuthModal();
    setBusy(true);
    try {
      const booking = await taxiApi.hire({ service, kind, driverId: vehicle.driver.id, pickup, dropoff, phone });
      if (booking.payment_error) toast.error(booking.payment_error);
      else toast.success(booking.status === 'confirmed' ? 'Booked. Your driver is coming.' : 'Approve the payment on your phone.');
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
          <h2 className="font-extrabold text-lg text-gray-900">{service === 'taxi' ? 'Take this taxi' : `Hire this ${kind}`}</h2>
          <DriverBadge driver={vehicle.driver} />
          <dl className="text-sm space-y-1.5 rounded-2xl bg-[#faf6f2] p-3">
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Pickup</dt><dd className="font-bold text-right">{pickup?.address || 'Your point'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-stone-500">{service === 'move' ? 'Deliver to' : 'Drop-off'}</dt><dd className="font-bold text-right">{dropoff?.address || 'Your point'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Distance</dt><dd className="font-bold">{formatMeters(result.distance_m)}</dd></div>
            <div className="flex justify-between gap-3 border-t border-stone-200 pt-2"><dt className="font-bold">You pay</dt><dd className="font-black text-[#2b1206]">{rwf(vehicle.total_rwf)}</dd></div>
          </dl>
          <p className="text-xs text-stone-500">You pay in the app now. KitchenLink pays the driver after the trip, and refunds you if the driver cancels. Cancelling is free until the driver is on the way.</p>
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
