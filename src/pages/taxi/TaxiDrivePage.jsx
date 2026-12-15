import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, ChevronRight, Clock, FileCheck2, MapPin, Plus, Radio } from 'lucide-react';
import TaxiShell, { SignInFirst, rwf, timeText } from '../../components/taxi/TaxiShell';
import EmptyState, { ErrorState } from '../../components/common/EmptyState';
import { taxiApi, toApiPlace } from '../../api/taxiApi';
import PlaceField from '../../components/taxi/PlaceField';
import { NowBadge } from '../../components/taxi/HireFinder';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';
import { MOVE_KINDS, SERVICE_LABEL, kindLabel } from '../../components/taxi/taxiCategories';

/**
 * Drive: become a driver (licence and car, checked by KitchenLink), then
 * post the rides you are already making; passengers book and pay in the app.
 */
export default function TaxiDrivePage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell title="Drive" subtitle="Share your free seats on a trip you are making, or take Taxi and Move in/out hires.">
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
  const service = driver.service || ((driver.vehicle?.kind || 'car') === 'car' ? 'ride' : 'move');
  const empty = service === 'ride'
    ? 'Post a ride you are making: passengers see it on the Taxi page and book a seat.'
    : service === 'taxi' ? 'Go on duty: customers near you see your taxi and hire it.' : 'Go on duty: customers moving house see your vehicle and book it.';
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-stone-200 p-4 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-bold text-gray-900"><BadgeCheck className="w-5 h-5 text-emerald-600" /> Verified driver · {SERVICE_LABEL[service]} · {kindLabel(driver.vehicle.kind)} · {[driver.vehicle.make, driver.vehicle.model].filter(Boolean).join(' ')} · {driver.vehicle.plate_number}</p>
        <div className="flex flex-wrap gap-2">
          <Link to="/taxi/drive/earnings" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">My earnings</Link>
          {service === 'ride' && <Link to="/taxi/drive/new" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm"><Plus className="w-4 h-4" /> Publish a journey</Link>}
        </div>
      </div>
      {service === 'ride' ? <TaxiSwitch driver={driver} /> : <Availability driver={driver} />}
      <div className="flex gap-2">
        {['upcoming', 'past'].map((s) => (
          <button key={s} type="button" onClick={() => setScope(s)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${scope === s ? 'bg-[#2b1206] text-white' : 'bg-stone-100 text-stone-600'}`}>{s === 'upcoming' ? (service === 'ride' ? 'Upcoming' : 'My jobs') : 'Past'}</button>
        ))}
      </div>
      {list.isPending ? <div className="h-28 rounded-3xl bg-stone-100 animate-pulse" />
        : (list.data?.journeys ?? []).length === 0 ? <EmptyState title={scope === 'upcoming' ? (service === 'ride' ? 'No journeys yet' : 'No jobs yet') : 'No past journeys'} message={empty} />
          : list.data.journeys.map((j) => (
            <Link key={j.id} to={`/taxi/drive/journeys/${j.id}`} className="block rounded-3xl bg-white border border-stone-200 p-4 hover:shadow-md transition">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-sm text-gray-900 truncate">{j.service && j.service !== 'ride' ? `${SERVICE_LABEL[j.service]}: ` : ''}{j.origin.address || 'Start'} → {j.destination.address || 'Destination'}</p>
                  {j.service && j.service !== 'ride'
                    ? <p className="text-xs text-stone-500">{timeText(j.move?.at || j.created_at)} · hired by a customer · {j.status}{j.move?.loaders ? ` · ${j.move.loaders} loaders` : ''}</p>
                    : <p className="text-xs text-stone-500">{timeText(j.departure_at)} · {j.seats_available}/{j.seats_total} seats free{j.price_per_seat_rwf ? ` · ${rwf(j.price_per_seat_rwf)} a seat the whole way` : ''} · {j.status}</p>}
                  {j.move && !j.move.accepted && j.status !== 'cancelled' && <p className="mt-1 text-xs font-black text-amber-700">New job: open it to accept</p>}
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
 * TAXI and MOVE IN/OUT: on duty, customers see you as Available (or In use
 * while on a job); off duty, a taxi stays listed as Off duty. The position goes
 * with it, and again every minute while this page is open (no background
 * location); a taxi without a fresh position is shown at its stage.
 */
function Availability({ driver }) {
  const toast = useToast();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const on = Boolean(driver.on_duty ?? driver.available);
  const taxi = driver.service === 'taxi';
  const where = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot share your location.'));
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => reject(new Error('Allow location so customers near you can find you.')), { enableHighAccuracy: true, timeout: 15000 });
    return undefined;
  });
  const set = async (next) => {
    setBusy(true);
    try {
      // A taxi with a stage can go on duty without sharing its location.
      const point = next ? await where().catch((e) => { if (taxi && driver.stage) return null; throw e; }) : null;
      await taxiApi.setAvailability(next, point);
      client.invalidateQueries({ queryKey: ['taxi', 'driver'] });
      toast.success(next ? 'You are on duty.' : 'You are off duty.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!on) return undefined;
    const timer = setInterval(() => { where().then((p) => taxiApi.setAvailability(true, p)).catch(() => null); }, 60000);
    return () => clearInterval(timer);
  }, [on]);
  const kind = driver.vehicle?.kind || 'car';
  return (
    <div className="rounded-3xl bg-white border border-stone-200 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-extrabold text-gray-900"><Radio className={`w-5 h-5 ${on ? 'text-emerald-600' : 'text-stone-400'}`} /> {taxi ? 'Your taxi' : `Move in/out · ${kindLabel(kind)}`} {driver.now_label && <NowBadge now={driver.now} label={driver.now_label} />}</p>
          <p className="text-xs text-stone-500">{on
            ? (driver.now === 'in_use' ? 'You are on a job: customers see your vehicle as In use until you finish it.' : 'Customers near you can hire you now. Keep this page open so your position stays fresh.')
            : taxi ? 'Customers still see your taxi, marked Off duty. Go on duty to take hires.' : 'Go on duty when you can take moving jobs.'}</p>
        </div>
        <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={() => set(!on)} className={`flex-shrink-0 px-4 py-2.5 rounded-xl font-bold text-sm disabled:opacity-60 ${on ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-gray-900'}`}>{on ? 'On duty' : 'Off duty'}</button>
      </div>
      {taxi && <TaxiSwitch driver={driver} />}
    </div>
  );
}

/**
 * A car drives for RIDE (posts its trips) or TAXI (always listed, hired on
 * demand from its stage). Ride drivers can become a taxi here, and back.
 */
function TaxiSwitch({ driver }) {
  const toast = useToast();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState(() => (driver.stage ? { lat: driver.stage.latitude, lng: driver.stage.longitude, address: driver.stage.address } : null));
  const [busy, setBusy] = useState(false);
  const taxi = driver.service === 'taxi';
  if ((driver.vehicle?.kind || 'car') !== 'car') return null;
  const save = async (body, done) => {
    setBusy(true);
    try {
      await taxiApi.updateDriver(body);
      client.invalidateQueries({ queryKey: ['taxi'] });
      toast.success(done);
      setOpen(false);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!open) {
    return (
      <div className={taxi ? 'flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3' : 'rounded-3xl bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-2'}>
        <p className="flex items-center gap-1.5 text-xs text-stone-600"><MapPin className="w-4 h-4 text-[#b5652b]" /> {taxi ? <>Stage: <span className="font-bold">{driver.stage?.address || 'not set'}</span></> : 'You post the trips you make. Drive full time? Work as a taxi.'}</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs">{taxi ? 'Change my stage' : 'Work as a taxi'}</button>
          {taxi && <button type="button" disabled={busy} onClick={() => save({ service: 'ride' }, 'You now post rides.')} className="px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs">Go back to Ride</button>}
        </div>
      </div>
    );
  }
  return (
    <div className={`${taxi ? 'border-t border-stone-100 pt-3' : 'rounded-3xl bg-white border border-stone-200 p-4'} space-y-2`}>
      <PlaceField label="Your stage (where you wait for customers)" value={stage} onChange={setStage} placeholder="e.g. Nyabugogo taxi park" allowMyLocation />
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs">Back</button>
        <button type="button" disabled={busy || !stage} onClick={() => save({ service: 'taxi', stage }, taxi ? 'Stage saved.' : 'You are now a taxi. Go on duty to take hires.')} className="px-3 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs disabled:opacity-50">{taxi ? 'Save' : 'Work as a taxi'}</button>
      </div>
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
    kind: driver?.vehicle?.kind || 'car',
    service: driver?.service || ((driver?.vehicle?.kind || 'car') === 'car' ? 'ride' : 'move'),
  }));
  const [stage, setStage] = useState(() => (driver?.stage ? { lat: driver.stage.latitude, lng: driver.stage.longitude, address: driver.stage.address } : null));
  const pickService = (service) => setForm((f) => ({ ...f, service, kind: service === 'move' ? (f.kind === 'car' ? 'pickup' : f.kind) : 'car' }));
  const [licence, setLicence] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const hasLicence = (driver?.documents || []).some((d) => d.kind === 'licence');

  const submit = async (event) => {
    event.preventDefault();
    const body = new FormData();
    if (form.service === 'taxi' && !stage) return toast.error('Choose your stage: where you wait for customers.');
    body.append('service', form.service);
    if (form.service === 'taxi') body.append('stage', JSON.stringify(toApiPlace(stage)));
    body.append('vehicle', JSON.stringify({ kind: form.kind, make: form.make, colour: form.colour, plate_number: form.plate_number, ...(form.kind === 'car' ? { seats: Number(form.seats) } : {}) }));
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
    return undefined;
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
        <h2 className="font-extrabold text-gray-900">How will you drive?</h2>
        <div className="mt-3 grid sm:grid-cols-3 gap-2" role="radiogroup" aria-label="How will you drive?">
          {[
            ['ride', 'Ride', 'Post the trips you make and share your free seats.'],
            ['taxi', 'Taxi', 'Drive full time: customers hire you on demand from your stage.'],
            ['move', 'Move in/out', 'A rifani, pickup or truck for moving house or office.'],
          ].map(([id, label, hint]) => (
            <button key={id} type="button" role="radio" aria-checked={form.service === id} onClick={() => pickService(id)} className={`rounded-2xl border p-3 text-left ${form.service === id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>
              <span className="block font-black text-sm">{label}</span>
              <span className={`mt-1 block text-[11px] leading-snug ${form.service === id ? 'text-white/75' : 'text-stone-500'}`}>{hint}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <h2 className="font-extrabold text-gray-900">Your vehicle</h2>
        <div className="mt-3 grid sm:grid-cols-2 gap-3">
          {form.service === 'move' && <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Type</span>
            <select value={form.kind} onChange={set('kind')} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
              {MOVE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </label>}
          {input('make', form.kind === 'car' ? 'Car' : 'Make and model', { required: true, placeholder: form.kind === 'car' ? 'Toyota Corolla' : 'Isuzu Elf' })}
          {input('colour', 'Colour', { required: true, placeholder: 'Silver' })}
          {input('plate_number', 'Plate number', { required: true, placeholder: 'RAB 123 C' })}
          {form.kind === 'car' && <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Passenger seats</span>
            <select value={form.seats} onChange={set('seats')} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>}
        </div>
        {form.service === 'taxi' && <div className="mt-3"><PlaceField label="Your stage (where you wait for customers)" value={stage} onChange={setStage} placeholder="e.g. Nyabugogo taxi park" allowMyLocation /></div>}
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
