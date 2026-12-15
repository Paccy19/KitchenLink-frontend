import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Camera, Flag, Phone, PhoneCall, Share2, ShieldAlert } from 'lucide-react';
import TaxiShell, { DriverBadge, SignInFirst, rwf, timeText } from '../../components/taxi/TaxiShell';
import TaxiRouteMap from '../../components/taxi/TaxiRouteMap';
import { ChatPanel, PaymentDialog, RateDialog, ReportDialog, TaxiDialog } from '../../components/taxi/TaxiTrust';
import { ErrorState } from '../../components/common/EmptyState';
import { formatMeters, taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';

const PAYMENT_LABEL = {
  paid: 'Paid by mobile money (held until the ride ends)',
  pending: 'Approve the payment on your phone',
  failed: 'The payment did not go through',
  unpaid: 'Not paid yet',
  partly_refunded: 'Partly refunded',
  refunded: 'Refunded',
};

/** One seat booking for the passenger: status, the trip on the map, what they can do now. */
export default function TaxiBookingPage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell>
      <Link to="/taxi/bookings" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d] mb-3"><ArrowLeft className="w-4 h-4" /> My rides</Link>
      {isAuthenticated ? <Booking /> : <SignInFirst message="Sign in to see this ride." />}
    </TaxiShell>
  );
}

function Booking() {
  const { bookingId } = useParams();
  const toast = useToast();
  const client = useQueryClient();
  const [busy, setBusy] = useState('');
  const [dialog, setDialog] = useState(null); // 'pay' | 'rate' | 'report' | 'sos'
  // Every 4 s while a mobile money payment waits on the phone, else every 10 s.
  const { data: b, error, refetch, isPending } = useQuery({ queryKey: ['taxi', 'booking', bookingId], queryFn: () => taxiApi.booking(bookingId), refetchInterval: (q) => (q.state.data?.payment_status === 'pending' ? 4000 : 10000) });
  const j = b?.journey;
  const routes = useMemo(() => (j ? [{ id: j.id, coords: j.route, highlighted: true }] : []), [j]);
  const points = useMemo(() => (b ? [
    { lat: b.pickup.latitude, lng: b.pickup.longitude, emoji: 'A', color: '#2b1206', label: 'Pickup' },
    { lat: b.dropoff.latitude, lng: b.dropoff.longitude, emoji: 'B', color: '#b5652b', label: 'Drop-off' },
    ...(b.driver_location ? [{ lat: b.driver_location.latitude, lng: b.driver_location.longitude, emoji: '🚗', color: '#1d4ed8', label: 'Your driver' }] : []),
  ] : []), [b]);

  if (error) return <ErrorState message={error.message} onRetry={refetch} />;
  if (isPending) return <div className="h-64 rounded-3xl bg-stone-100 animate-pulse" />;

  const refresh = () => client.invalidateQueries({ queryKey: ['taxi'] });
  const run = async (key, fn, done) => {
    setBusy(key);
    try {
      const result = await fn();
      if (result?.payment_error) toast.error(result.payment_error);
      else if (done) toast.success(done);
      refresh();
    } catch (e) {
      toast.error(e.message);
      throw e;
    } finally {
      setBusy('');
    }
  };
  const cancel = () => {
    const fee = b.cancellation_fee_rwf || 0;
    const msg = fee > 0 ? `Cancelling now costs ${rwf(fee)} (it goes to the driver). Why are you cancelling?` : 'Why are you cancelling? (optional)';
    const reason = window.prompt(msg);
    if (reason === null) return;
    run('cancel', () => taxiApi.bookingAction(b.id, 'cancel', { reason }), hire ? 'Cancelled.' : 'Seat cancelled.').catch(() => null);
  };
  const dispute = () => {
    const reason = window.prompt('What went wrong? KitchenLink will look at it (at least 10 characters).');
    if (!reason) return;
    run('dispute', () => taxiApi.dispute(b.id, reason), 'Dispute sent.').catch(() => null);
  };
  const share = () => run('share', async () => {
    const { url } = await taxiApi.share(b.id);
    if (navigator.share) await navigator.share({ title: 'Follow my ride', url }).catch(() => null);
    else await navigator.clipboard?.writeText(url);
    return null;
  }, 'Link ready: send it to someone you trust.').catch(() => null);

  const live = ['confirmed', 'driver_arriving', 'picked_up'].includes(b.status);
  const hire = ['taxi', 'move'].includes(b.service);
  const has = (action) => b.allowed_actions.includes(action);

  return (
    <div className="grid lg:grid-cols-[minmax(0,440px)_1fr] gap-5">
      <div className="space-y-4">
        <div className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-stone-500">{b.reference}</p>
            <span className="rounded-full bg-[#fbeee0] px-2.5 py-1 text-[11px] font-black text-[#6d391d]">{b.status_label}</span>
          </div>
          {j && <DriverBadge driver={j.driver} />}
          {b.pickup_code && (
            <div className="rounded-2xl bg-[#2b1206] text-white p-4 text-center">
              <p className="text-xs font-bold text-white/70">Your pickup code: show it to the driver</p>
              <p className="mt-1 font-black text-4xl tracking-[0.3em]">{b.pickup_code}</p>
            </div>
          )}
          <dl className="text-sm space-y-1.5">
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Pickup</dt><dd className="font-bold text-right">{b.pickup.label || 'Your point'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-stone-500">Drop-off</dt><dd className="font-bold text-right">{b.dropoff.label || 'Your point'}</dd></div>
            {b.eta_pickup && live && <div className="flex justify-between gap-3"><dt className="text-stone-500">Driver at your pickup</dt><dd className="font-bold">{timeText(b.eta_pickup)}</dd></div>}
            {j?.vehicle?.plate_number && ['confirmed', 'driver_arriving', 'picked_up'].includes(b.status) && <div className="flex justify-between gap-3"><dt className="text-stone-500">Car</dt><dd className="font-bold">{[j.vehicle.colour, j.vehicle.make, j.vehicle.model].filter(Boolean).join(' ')} · {j.vehicle.plate_number}</dd></div>}
            {!hire && <div className="flex justify-between gap-3"><dt className="text-stone-500">Seats</dt><dd className="font-bold">{b.seats}</dd></div>}
            {j?.move && <div className="flex justify-between gap-3"><dt className="text-stone-500">When</dt><dd className="font-bold">{j.move.scheduled ? timeText(j.move.at) : 'Now'}</dd></div>}
            {j?.move?.loaders > 0 && <div className="flex justify-between gap-3"><dt className="text-stone-500">Loaders</dt><dd className="font-bold">{j.move.loaders}{j.move.loaders_rwf ? ` · ${rwf(j.move.loaders_rwf)}` : ''}</dd></div>}
            {j?.move?.items && <div className="flex justify-between gap-3"><dt className="text-stone-500">Moving</dt><dd className="font-bold text-right">{j.move.items}</dd></div>}
            {b.distance_m > 0 && <div className="flex justify-between gap-3"><dt className="text-stone-500">Distance</dt><dd className="font-bold">{formatMeters(b.distance_m)}</dd></div>}
            <div className="flex justify-between gap-3 border-t border-stone-100 pt-2"><dt className="font-bold">Fare</dt><dd className="font-black text-[#2b1206]">{rwf(b.total_rwf)}</dd></div>
            {b.payment_method && <div className="flex justify-between gap-3"><dt className="text-stone-500">Payment</dt><dd className="font-bold text-right">{PAYMENT_LABEL[b.payment_status] || b.payment_status}</dd></div>}
            {b.fee_rwf > 0 && <div className="flex justify-between gap-3"><dt className="text-stone-500">Fee kept</dt><dd className="font-bold">{rwf(b.fee_rwf)}</dd></div>}
            {b.refunded_rwf > 0 && <div className="flex justify-between gap-3"><dt className="text-stone-500">Refund</dt><dd className="font-bold">{rwf(b.refunded_rwf)}</dd></div>}
          </dl>
          {b.status === 'pending_payment' && b.payment_status !== 'pending' && <p className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">Pay to keep your seat: unpaid seats are freed after 15 minutes.</p>}
          {b.payment_status === 'pending' && <p className="rounded-2xl bg-[#fbeee0] p-3 text-xs text-[#6d391d] font-bold">Approve the payment on your phone. Your seat is booked as soon as it arrives.</p>}
          {b.payment_status === 'pending' && <button type="button" onClick={() => run('check', () => taxiApi.checkPayment(b.id), null).catch(() => null)} className="text-xs font-bold text-[#b5652b]">I approved it: check again</button>}
          {j?.move && <MovePhoto booking={b} move={j.move} onDone={refresh} />}
          {b.dispute && <p className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">Dispute: {b.dispute.reason}{b.dispute.resolution ? ` · Decision: ${b.dispute.resolution}` : ' · KitchenLink is looking into it.'}</p>}
          {b.cancel_reason && <p className="text-xs text-stone-500">Reason: {b.cancel_reason}</p>}
          {j?.notes && <p className="text-xs text-stone-500">Driver's notes: {j.notes}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            {has('pay') && <button type="button" onClick={() => setDialog('pay')} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm">Pay</button>}
            {has('rate') && <button type="button" onClick={() => setDialog('rate')} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm">Rate your driver</button>}
            {has('cancel') && <button type="button" disabled={Boolean(busy)} onClick={cancel} className="px-4 py-2.5 rounded-xl bg-red-50 text-red-700 font-bold text-sm">{hire ? 'Cancel' : 'Cancel my seat'}{b.cancellation_fee_rwf ? ` (${rwf(b.cancellation_fee_rwf)} fee)` : ''}</button>}
            {has('dispute') && <button type="button" disabled={Boolean(busy)} onClick={dispute} className="px-4 py-2.5 rounded-xl bg-amber-50 text-amber-800 font-bold text-sm">Something went wrong</button>}
          </div>
        </div>

        {live && (
          <div className="rounded-3xl bg-white border border-stone-200 p-4 flex flex-wrap gap-2">
            <button type="button" onClick={share} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs"><Share2 className="w-4 h-4" /> Share my ride</button>
            <button type="button" onClick={() => setDialog('report')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs"><Flag className="w-4 h-4" /> Report</button>
            {b.driver_phone && (
              <a href={`tel:${b.driver_phone}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs"><PhoneCall className="w-4 h-4" /> Call the driver</a>
            )}
            <button type="button" onClick={() => setDialog('sos')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 text-white font-bold text-xs"><ShieldAlert className="w-4 h-4" /> SOS</button>
          </div>
        )}
        {b.can_message && <ChatPanel bookingId={b.id} title="Messages with your driver" />}
        <ol className="rounded-3xl bg-white border border-stone-200 p-5 space-y-2">
          {b.history.map((h, i) => (
            <li key={i} className="text-xs text-stone-600"><span className="font-bold text-gray-900">{h.note || h.status}</span> · {timeText(h.at)}</li>
          ))}
        </ol>
      </div>
      <TaxiRouteMap routes={routes} points={points} className="h-[360px] lg:h-[560px] lg:sticky lg:top-24" fitKey={b.id} />

      {dialog === 'pay' && (
        <PaymentDialog
          amount={b.total_rwf}
          onClose={() => setDialog(null)}
          onSubmit={({ phone }) => run('pay', () => taxiApi.pay(b.id, phone), 'Approve the payment on your phone.')}
        />
      )}
      {dialog === 'rate' && <RateDialog who="driver" onClose={() => setDialog(null)} onSubmit={(stars, comment) => run('rate', () => taxiApi.rate(b.id, stars, comment), 'Thank you for rating.')} />}
      {dialog === 'report' && <ReportDialog bookingId={b.id} onClose={() => setDialog(null)} />}
      {dialog === 'sos' && <SosDialog booking={b} onClose={() => setDialog(null)} />}
    </div>
  );
}

/** In danger: call 112, and tell KitchenLink (urgent) and your emergency contact. */
function SosDialog({ booking, onClose }) {
  const toast = useToast();
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const alert = async () => {
    setBusy(true);
    try {
      setResult(await taxiApi.sos(booking.id, 'SOS pressed during the ride.'));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <TaxiDialog title="Emergency" onClose={onClose}>
      <a href="tel:112" className="flex items-center justify-center gap-2 w-full py-4 rounded-2xl bg-red-600 text-white font-black text-lg"><Phone className="w-5 h-5" /> Call 112 (police)</a>
      <a href="tel:912" className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl bg-red-50 text-red-700 font-bold text-sm">Call 912 (ambulance)</a>
      {result ? (
        <p className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900">
          KitchenLink was alerted.{result.emergency_contact_told ? ' Your emergency contact got a text with your ride.' : ''}{result.share_url ? ` Your ride's link: ${result.share_url}` : ''}
        </p>
      ) : (
        <button type="button" disabled={busy} onClick={alert} className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-gray-900 text-white font-bold text-sm disabled:opacity-60"><AlertTriangle className="w-4 h-4" /> Alert KitchenLink and my emergency contact</button>
      )}
      <p className="text-xs text-stone-500">Set your emergency contact in My rides → Safety.</p>
      <button type="button" onClick={onClose} className="w-full py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Close</button>
    </TaxiDialog>
  );
}

/** MOVE IN/OUT: a photo of the things to move, so the driver knows what to expect. */
function MovePhoto({ booking, move, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const open = ['pending_payment', 'confirmed', 'driver_arriving'].includes(booking.status);
  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      await taxiApi.itemsPhoto(booking.id, file);
      toast.success('Photo added: your driver can see it.');
      onDone();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      {move.items_photo_url && <img src={move.items_photo_url} alt="What you are moving" className="w-full max-h-48 object-cover rounded-2xl" />}
      {open && (
        <label className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs cursor-pointer ${busy ? 'opacity-60' : ''}`}>
          <Camera className="w-4 h-4" /> {busy ? 'Sending…' : move.items_photo_url ? 'Change the photo of your things' : 'Add a photo of your things'}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      )}
    </div>
  );
}
