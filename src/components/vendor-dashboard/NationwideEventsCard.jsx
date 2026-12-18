import React, { useCallback, useEffect, useState } from 'react';
import { Globe2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { vendorApi } from '../../api/vendorApi';
import { useToast } from '../common/Toast';
import { useVendor } from '../../context/VendorContext';
import ConsentRequestsCard from './ConsentRequestsCard';

/**
 * Nationwide events: whether customers anywhere in Rwanda can order from this
 * kitchen, and the kitchen's own travel fee for orders beyond the delivery
 * workers' range, which it brings itself and keeps in full. Taking part is the
 * kitchen's choice: it starts only when the kitchen accepts KitchenLink's
 * invitation, and the kitchen can stop at any time.
 */
export default function NationwideEventsCard() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { can } = useVendor();
  const query = useQuery({ queryKey: ['vendor', 'nationwide'], queryFn: vendorApi.nationwide });
  const info = query.data || null;
  const [base, setBase] = useState('');
  const [perKm, setPerKm] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveNote, setLeaveNote] = useState('');

  const apply = useCallback(
    (next) => {
      if (!next) return;
      queryClient.setQueryData(['vendor', 'nationwide'], next);
    },
    [queryClient],
  );
  useEffect(() => {
    if (!info) return;
    setBase(String(info.travel_base_fee_rwf ?? 0));
    setPerKm(String(info.travel_per_km_rwf ?? 0));
  }, [info]);

  if (!info) return null; // the card stays hidden when the API is unavailable
  const consent = info.consent || {};
  const mayDecide = can('settings.kitchen_settings');

  const withdraw = async () => {
    setBusy(true);
    try {
      apply(await vendorApi.withdrawNationwide(leaveNote));
      queryClient.invalidateQueries({ queryKey: ['vendor', 'consent-requests'] });
      setLeaving(false);
      setLeaveNote('');
      toast.success('You stopped taking nationwide orders. Orders already placed stay as they are.');
    } catch (error) {
      toast.error(error.message || 'Could not stop nationwide orders.');
    } finally {
      setBusy(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      apply(await vendorApi.saveNationwide({ travel_base_fee_rwf: Number(base) || 0, travel_per_km_rwf: Number(perKm) || 0 }));
      toast.success('Travel fee saved.');
    } catch (error) {
      toast.error(error.message || 'Could not save your travel fee.');
    } finally {
      setBusy(false);
    }
  };

  const maxKm = info.platform_delivery_max_km;
  const exampleKm = Math.max(100, Math.ceil((maxKm || 0) / 10) * 10 + 50);
  const example = (Number(base) || 0) + (Number(perKm) || 0) * exampleKm;
  const inputClass = 'mt-1 w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-200 focus:border-[#542813] outline-none';

  return (
    <div className="rounded-3xl bg-white border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
          <Globe2 className="w-3.5 h-3.5" /> Nationwide events
        </p>
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
            info.enabled ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-stone-100 text-stone-600 border-stone-200'
          }`}
        >
          {info.enabled ? 'On' : 'Off'}
        </span>
      </div>

      <ConsentRequestsCard kind="nationwide" />

      {consent.needs_review && (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
          Your kitchen takes nationwide orders since before KitchenLink asked kitchens to agree to it. It is optional: keep it, or stop below.
        </p>
      )}

      {info.enabled ? (
        <p className="text-sm text-stone-700">
          Customers anywhere in Rwanda can order from you. Within <strong>{maxKm} km</strong> of your kitchen a KitchenLink delivery worker
          brings the order as usual. Farther away, <strong>you bring it yourself</strong>: the customer pays your travel fee, you keep all of
          it, and you finish the order by entering the customer's code when you hand the food over. Far orders are always scheduled ahead.
        </p>
      ) : (
        <p className="text-sm text-stone-700">
          You deliver within <strong>{maxKm} km</strong> of your kitchen. Taking orders from anywhere in Rwanda is optional: it only
          starts if you accept an invitation from KitchenLink{info.by_type ? ' (Caterers are often invited)' : ''}. Contact support if your
          kitchen handles big events and you would like an invitation.
        </p>
      )}

      {info.enabled && mayDecide && (
        <div className="pt-1">
          {!leaving ? (
            <button type="button" onClick={() => setLeaving(true)} className="text-xs font-bold text-red-700 underline">
              Stop taking nationwide orders
            </button>
          ) : (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 space-y-2">
              <p className="text-xs text-red-900">
                New customers far away will no longer be able to order from you. Orders already placed are not affected. To take part again
                later, KitchenLink has to invite you again.
              </p>
              <input
                type="text"
                maxLength={300}
                value={leaveNote}
                onChange={(event) => setLeaveNote(event.target.value)}
                placeholder="Why are you stopping? (optional)"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-red-200 bg-white outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={withdraw} className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50">
                  {busy ? 'Stopping…' : 'Stop nationwide orders'}
                </button>
                <button type="button" disabled={busy} onClick={() => setLeaving(false)} className="px-4 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700">
                  Keep them
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {info.enabled && (
        <form onSubmit={save} className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 pt-1 border-t border-stone-100">
          <label className="block pt-3">
            <span className="text-[11px] font-bold text-stone-500 uppercase">Travel fee: fixed part (RWF)</span>
            <input
              type="number"
              min={info.ranges.base_fee_rwf[0]}
              max={info.ranges.base_fee_rwf[1]}
              step={500}
              value={base}
              onChange={(event) => setBase(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block pt-3">
            <span className="text-[11px] font-bold text-stone-500 uppercase">Plus per km (RWF)</span>
            <input
              type="number"
              min={info.ranges.per_km_rwf[0]}
              max={info.ranges.per_km_rwf[1]}
              step={50}
              value={perKm}
              onChange={(event) => setPerKm(event.target.value)}
              className={inputClass}
            />
          </label>
          <p className="min-[420px]:col-span-2 text-xs text-stone-500">
            Example: an event {exampleKm} km away pays <strong className="text-gray-900">{example.toLocaleString()} RWF</strong> travel fee, on
            top of the food.
          </p>
          <div className="min-[420px]:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white text-xs font-bold disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save travel fee'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
