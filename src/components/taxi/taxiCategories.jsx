import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CarFront, CarTaxiFront, KeyRound, Route, Truck } from 'lucide-react';

/**
 * The taxi page's three categories:
 * - TAXI: a car just for you (hire one of the available cars).
 * - RIDE: the rides drivers post, a seat on one going your way.
 * - MOVE IN/OUT: a rifani, a pickup (like a Hilux) or a truck for your things.
 * The choice lives in the address (?service=taxi|ride|move&kind=rifani|pickup|truck),
 * so Find, My rides and the back button all follow it. The prices per km are
 * the server's (shown once it answers).
 */
export const TAXI_CATEGORIES = [
  { id: 'taxi', label: 'Taxi', hint: 'A car just for you', icon: CarTaxiFront },
  { id: 'ride', label: 'Ride', hint: 'Share a ride going your way', icon: Route },
  { id: 'move', label: 'Move in/out', hint: 'Rifani, pickup or truck', icon: Truck },
];

export const MOVE_KINDS = [
  { id: 'rifani', label: 'Rifani', plural: 'Rifani' },
  { id: 'pickup', label: 'Pickup (like a Hilux)', plural: 'Pickups' },
  { id: 'truck', label: 'Truck', plural: 'Trucks' },
];

export const VEHICLE_KINDS = [{ id: 'car', label: 'Car' }, ...MOVE_KINDS];
export const kindLabel = (kind) => VEHICLE_KINDS.find((k) => k.id === kind)?.label || 'Car';
export const SERVICE_LABEL = { ride: 'Ride', taxi: 'Taxi', move: 'Move in/out' };

/** The chosen category and moving vehicle, from the address. */
export function useTaxiCategory() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('service');
  const service = TAXI_CATEGORIES.some((c) => c.id === raw) ? raw : 'ride';
  const rawKind = params.get('kind');
  const kind = MOVE_KINDS.some((k) => k.id === rawKind) ? rawKind : 'rifani';
  const choose = (next, nextKind) => {
    const out = new URLSearchParams(params);
    out.set('service', next);
    if (next === 'move') out.set('kind', nextKind || kind);
    else out.delete('kind');
    setParams(out, { replace: true });
  };
  return { service, kind, choose, query: `?service=${service}${service === 'move' ? `&kind=${kind}` : ''}` };
}

/** "Find a taxi", "Find a ride", "Find trucks". */
export const findLabel = (service, kind) => {
  if (service === 'taxi') return 'Find a taxi';
  if (service === 'move') return `Find ${(MOVE_KINDS.find((k) => k.id === kind)?.plural || 'vehicles').toLowerCase()}`;
  return 'Find a ride';
};

/**
 * The three categories as big buttons (in the hero), and for MOVE IN/OUT the
 * vehicle dropdown under them.
 */
export function CategoryPicker({ onPicked }) {
  const { service, kind, choose } = useTaxiCategory();
  return (
    <div className="mt-4 w-full max-w-xl">
      <div role="radiogroup" aria-label="What do you need?" className="grid grid-cols-3 gap-2">
        {TAXI_CATEGORIES.map(({ id, label, hint, icon: Icon }) => {
          const selected = service === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => { choose(id); onPicked?.(id); }}
              className={`rounded-2xl px-3 py-3 text-left transition border ${selected ? 'bg-[#2b1206] text-white border-[#2b1206] shadow-lg' : 'bg-white text-[#2b1206] border-stone-200 hover:border-[#b5652b]'}`}
            >
              <Icon className={`w-5 h-5 ${selected ? 'text-[#f7a23b]' : 'text-[#b5652b]'}`} aria-hidden="true" />
              <span className="mt-1 block font-black text-sm">{label}</span>
              <span className={`hidden sm:block text-[11px] leading-snug ${selected ? 'text-white/75' : 'text-stone-500'}`}>{hint}</span>
            </button>
          );
        })}
      </div>
      {service === 'move' && (
        <label className="mt-2 block">
          <span className="sr-only">Vehicle</span>
          <select
            value={kind}
            onChange={(e) => { choose('move', e.target.value); onPicked?.('move'); }}
            className="w-full rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm font-bold text-[#2b1206]"
          >
            {MOVE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </label>
      )}
      {/* Car rental lives in My Neighbour → Nearby services (CAR_RENTAL.md): rent one, or rent yours out. */}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link to="/neighbour/services?cat=car_rental" data-testid="taxi-rent-a-car" className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-3 py-2.5 text-[#2b1206] hover:border-[#b5652b]">
          <CarFront className="w-5 h-5 text-[#b5652b] flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0"><span className="block font-black text-sm">Rent a car</span><span className="hidden sm:block text-[11px] text-stone-500">Drive it yourself or with a driver</span></span>
        </Link>
        <Link to="/neighbour/services?tab=mine&mine=cars" data-testid="taxi-list-a-car" className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-3 py-2.5 text-[#2b1206] hover:border-[#b5652b]">
          <KeyRound className="w-5 h-5 text-[#b5652b] flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0"><span className="block font-black text-sm">List a car</span><span className="hidden sm:block text-[11px] text-stone-500">Rent your car out</span></span>
        </Link>
      </div>
    </div>
  );
}
