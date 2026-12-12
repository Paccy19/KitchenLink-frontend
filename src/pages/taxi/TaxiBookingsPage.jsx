import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import TaxiShell, { DriverBadge, SignInFirst, rwf, timeText } from '../../components/taxi/TaxiShell';
import EmptyState, { ErrorState } from '../../components/common/EmptyState';
import { taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';

const TONE = {
  pending_payment: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-emerald-100 text-emerald-800',
};

/** My rides: seat bookings, current then past. */
export default function TaxiBookingsPage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell title="My rides">
      {isAuthenticated ? <Rides /> : <SignInFirst message="Your rides are kept in your account." />}
    </TaxiShell>
  );
}

function Rides() {
  const active = useQuery({ queryKey: ['taxi', 'bookings', 'active'], queryFn: () => taxiApi.bookings('active'), refetchInterval: 15000 });
  const past = useQuery({ queryKey: ['taxi', 'bookings', 'past'], queryFn: () => taxiApi.bookings('past') });
  if (active.isError) return <ErrorState message={active.error?.message} onRetry={active.refetch} />;
  return (
    <div className="space-y-8">
      <SafetyCard />
      <section>
        <h2 className="font-extrabold text-gray-900 mb-2">Current</h2>
        {active.isPending ? <div className="h-28 rounded-3xl bg-stone-100 animate-pulse" />
          : (active.data?.bookings ?? []).length === 0 ? <EmptyState title="No rides yet" message="Pick a ride going your way on the Taxi page." />
            : <div className="space-y-3">{active.data.bookings.map((b) => <BookingRow key={b.id} booking={b} />)}</div>}
      </section>
      {(past.data?.bookings ?? []).length > 0 && (
        <section>
          <h2 className="font-extrabold text-gray-900 mb-2">Past</h2>
          <div className="space-y-3">{past.data.bookings.map((b) => <BookingRow key={b.id} booking={b} />)}</div>
        </section>
      )}
    </div>
  );
}

function BookingRow({ booking }) {
  const j = booking.journey;
  return (
    <Link to={`/taxi/bookings/${booking.id}`} className="block rounded-3xl bg-white border border-stone-200 p-4 hover:shadow-md transition">
      <div className="flex items-start justify-between gap-3">
        {j ? <DriverBadge driver={j.driver} compact /> : <span />}
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${TONE[booking.status] || 'bg-stone-100 text-stone-600'}`}>{booking.status_label}</span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="min-w-0 text-sm">
          <p className="font-bold text-gray-900 truncate">{booking.pickup.label || 'Pickup'} → {booking.dropoff.label || 'Drop-off'}</p>
          {j && <p className="text-xs text-stone-500">Leaves {timeText(j.departure_at)} · {booking.seats} {booking.seats === 1 ? 'seat' : 'seats'} · {rwf(booking.total_rwf)}</p>}
        </div>
        <ChevronRight className="w-4 h-4 text-stone-400 flex-shrink-0" />
      </div>
    </Link>
  );
}

/** Someone to tell in an emergency (SOS texts them your ride's link). */
function SafetyCard() {
  const toast = useToast();
  const { data, refetch } = useQuery({ queryKey: ['taxi', 'safety'], queryFn: taxiApi.safety });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [editing, setEditing] = useState(false);
  const contact = data?.emergency_contact;
  useEffect(() => {
    setName(contact?.name || '');
    setPhone(contact?.phone || '');
  }, [contact?.name, contact?.phone]);
  const save = async (event) => {
    event.preventDefault();
    try {
      await taxiApi.updateSafety({ name, phone });
      toast.success('Emergency contact saved.');
      setEditing(false);
      refetch();
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <section className="rounded-3xl bg-white border border-stone-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-extrabold text-sm text-gray-900"><ShieldCheck className="w-5 h-5 text-emerald-600" /> Safety</p>
        {!editing && <button type="button" onClick={() => setEditing(true)} className="text-xs font-bold text-[#b5652b]">{contact ? 'Change' : 'Add an emergency contact'}</button>}
      </div>
      {!editing ? (
        <p className="mt-1 text-xs text-stone-500">{contact ? `Emergency contact: ${contact.name} (${contact.phone}). SOS during a ride texts them your ride's link.` : 'Add someone we can text your ride to if you press SOS.'}</p>
      ) : (
        <form onSubmit={save} className="mt-3 grid sm:grid-cols-[1fr_1fr_auto] gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" required className="rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XXXXXXXX" inputMode="tel" required className="rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-sm">Save</button>
        </form>
      )}
    </section>
  );
}
