import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, ChevronRight, Clock, FileCheck2, Plus } from 'lucide-react';
import TaxiShell, { SignInFirst, rwf, timeText } from '../../components/taxi/TaxiShell';
import EmptyState, { ErrorState } from '../../components/common/EmptyState';
import { taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';

/**
 * Drive: become a driver (licence and car, checked by KitchenLink), then
 * post the rides you are already making; passengers book and pay in the app.
 */
export default function TaxiDrivePage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell title="Drive" subtitle="Going somewhere anyway? Share your free seats with passengers on your route.">
      {isAuthenticated ? <Drive /> : <SignInFirst message="Driving uses your KitchenLink account." />}
    </TaxiShell>
  );
}

function Drive() {
  const me = useQuery({ queryKey: ['taxi', 'driver'], queryFn: taxiApi.driver });
  const [editing, setEditing] = useState(false);
  if (me.isError) return <ErrorState message={me.error?.message} onRetry={me.refetch} />;
  if (me.isPending) return <div className="h-48 rounded-3xl bg-stone-100 animate-pulse" />;
  const driver = me.data.driver;
  if (!driver || editing || driver.status === 'rejected') {
    return <DriverApplication driver={driver} onDone={() => { setEditing(false); me.refetch(); }} />;
  }
  if (driver.status === 'pending') {
    return (
      <div className="rounded-3xl bg-white border border-stone-200 p-6 space-y-2">
        <p className="flex items-center gap-2 font-extrabold text-gray-900"><Clock className="w-5 h-5 text-amber-600" /> KitchenLink is checking your documents</p>
        <p className="text-sm text-stone-500">We check your licence and your car before you can take passengers. You will get a notification.</p>
        <button type="button" onClick={() => setEditing(true)} className="text-sm font-bold text-[#b5652b]">Change my details</button>
      </div>
    );
  }
  if (driver.status === 'suspended') {
    return <EmptyState title="Your driver account is suspended" message={driver.rejection_reason || 'Contact KitchenLink support.'} />;
  }
  return <Journeys driver={driver} />;
}

function Journeys({ driver }) {
  const [scope, setScope] = useState('upcoming');
  const list = useQuery({ queryKey: ['taxi', 'my-journeys', scope], queryFn: () => taxiApi.myJourneys(scope), refetchInterval: 15000 });
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-stone-200 p-4 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-bold text-gray-900"><BadgeCheck className="w-5 h-5 text-emerald-600" /> Verified driver · {[driver.vehicle.make, driver.vehicle.model].filter(Boolean).join(' ')} · {driver.vehicle.plate_number}</p>
        <div className="flex flex-wrap gap-2">
          <Link to="/taxi/drive/earnings" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">My earnings</Link>
          <Link to="/taxi/drive/new" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm"><Plus className="w-4 h-4" /> Publish a journey</Link>
        </div>
      </div>
      <div className="flex gap-2">
        {['upcoming', 'past'].map((s) => (
          <button key={s} type="button" onClick={() => setScope(s)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${scope === s ? 'bg-[#2b1206] text-white' : 'bg-stone-100 text-stone-600'}`}>{s === 'upcoming' ? 'Upcoming' : 'Past'}</button>
        ))}
      </div>
      {list.isPending ? <div className="h-28 rounded-3xl bg-stone-100 animate-pulse" />
        : (list.data?.journeys ?? []).length === 0 ? <EmptyState title={scope === 'upcoming' ? 'No journeys yet' : 'No past journeys'} message="Post a ride you are making: passengers see it on the Taxi page and book a seat." />
          : list.data.journeys.map((j) => (
            <Link key={j.id} to={`/taxi/drive/journeys/${j.id}`} className="block rounded-3xl bg-white border border-stone-200 p-4 hover:shadow-md transition">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-sm text-gray-900 truncate">{j.origin.address || 'Start'} → {j.destination.address || 'Destination'}</p>
                  <p className="text-xs text-stone-500">{timeText(j.departure_at)} · {j.seats_available}/{j.seats_total} seats free{j.price_per_seat_rwf ? ` · ${rwf(j.price_per_seat_rwf)} a seat the whole way` : ''} · {j.status}</p>
                  {(j.passengers_booked > 0 || j.passengers_paying > 0) && (
                    <p className="mt-1 text-xs font-bold text-[#b5652b]">{j.passengers_booked} booked{j.passengers_paying ? ` · ${j.passengers_paying} paying` : ''}</p>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-stone-400 flex-shrink-0" />
              </div>
            </Link>
          ))}
    </div>
  );
}

/**
 * The driver application, kept short: a photo of the driving licence and the
 * car (name, colour, plate, seats). The name and phone come from the account.
 */
function DriverApplication({ driver, onDone }) {
  const toast = useToast();
  const client = useQueryClient();
  const [form, setForm] = useState(() => ({
    make: [driver?.vehicle?.make, driver?.vehicle?.model].filter(Boolean).join(' '),
    colour: driver?.vehicle?.colour || '',
    plate_number: driver?.vehicle?.plate_number || '',
    seats: driver?.vehicle?.seats || 3,
  }));
  const [licence, setLicence] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const hasLicence = (driver?.documents || []).some((d) => d.kind === 'licence');

  const submit = async (event) => {
    event.preventDefault();
    const body = new FormData();
    body.append('vehicle', JSON.stringify({ make: form.make, colour: form.colour, plate_number: form.plate_number, seats: Number(form.seats) }));
    if (licence) body.append('licence', licence);
    setBusy(true);
    try {
      await taxiApi.applyDriver(body);
      toast.success('Sent. KitchenLink will check your licence.');
      client.invalidateQueries({ queryKey: ['taxi', 'driver'] });
      onDone();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const input = (k, label, props = {}) => (
    <label className="block">
      <span className="block text-xs font-bold text-stone-500 mb-1">{label}</span>
      <input value={form[k]} onChange={set(k)} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" {...props} />
    </label>
  );

  return (
    <form onSubmit={submit} className="rounded-3xl bg-white border border-stone-200 p-5 space-y-5 max-w-3xl">
      {driver?.status === 'rejected' && <p className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">KitchenLink asked for changes: {driver.rejection_reason}</p>}
      <div>
        <h2 className="font-extrabold text-gray-900">Your car</h2>
        <div className="mt-3 grid sm:grid-cols-2 gap-3">
          {input('make', 'Car', { required: true, placeholder: 'Toyota Corolla' })}
          {input('colour', 'Colour', { required: true, placeholder: 'Silver' })}
          {input('plate_number', 'Plate number', { required: true, placeholder: 'RAB 123 C' })}
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Passenger seats</span>
            <select value={form.seats} onChange={set('seats')} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
      </div>
      <label className="block rounded-2xl border border-dashed border-stone-300 p-3">
        <span className="flex items-center gap-2 text-sm font-bold text-gray-900"><FileCheck2 className="w-5 h-5 text-[#b5652b]" /> Driving licence{hasLicence ? ' · sent' : ''}</span>
        <span className="block text-xs text-stone-500">A photo or PDF. Only KitchenLink sees it.</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          required={!hasLicence}
          onChange={(e) => setLicence(e.target.files?.[0] || null)}
          className="mt-2 block w-full text-xs"
        />
      </label>
      <button type="submit" disabled={busy} className="px-5 py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-60">{busy ? 'Sending…' : driver ? 'Send my changes' : 'Send for verification'}</button>
    </form>
  );
}
