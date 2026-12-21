import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ShieldQuestion, X } from 'lucide-react';
import { vendorApi } from '../../api/vendorApi';
import { useToast } from '../common/Toast';

const KEY = ['vendor', 'consent-requests'];

const STATUS_LOOK = {
  accepted: { label: 'Accepted', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejected', tone: 'bg-stone-100 text-stone-600 border-stone-200' },
  withdrawn: { label: 'Withdrawn', tone: 'bg-stone-100 text-stone-600 border-stone-200' },
  expired: { label: 'Expired', tone: 'bg-stone-100 text-stone-500 border-stone-200' },
};
const when = (value) =>
  value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** One past request in plain words. */
function historyLine(r) {
  if (r.origin === 'vendor') return `You stopped taking part (${r.responded_by?.name || 'your kitchen'})`;
  const what = r.kind === 'vendor_type' ? `${r.current_label} → ${r.proposed_label}` : r.current_value ? 'Confirm taking part' : 'Invitation to take part';
  if (r.status === 'accepted' || r.status === 'rejected') return `${what} · ${r.status === 'accepted' ? 'accepted' : 'rejected'} by ${r.responded_by?.name || 'your kitchen'}`;
  if (r.closed_reason === 'outdated') return `${what} · no longer applied`;
  if (r.status === 'withdrawn') return `${what} · withdrawn by KitchenLink`;
  return `${what} · not answered in time`;
}

/**
 * Changes KitchenLink proposes to this kitchen (`kind`: vendor_type or
 * nationwide): the current setting, the proposed one, the reason, and Accept /
 * Reject. Nothing changes until the kitchen accepts. Past answers below.
 */
export default function ConsentRequestsCard({ kind, intro }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState({});
  const [showHistory, setShowHistory] = useState(false);
  const query = useQuery({ queryKey: [...KEY, kind], queryFn: () => vendorApi.consentRequests(kind), refetchInterval: 60_000 });
  const answer = useMutation({
    mutationFn: ({ id, decision }) => (decision === 'accept' ? vendorApi.acceptConsentRequest(id, notes[id] || '') : vendorApi.rejectConsentRequest(id, notes[id] || '')),
    onSuccess: (_result, { decision }) => {
      queryClient.invalidateQueries({ queryKey: KEY });
      toast.success(decision === 'accept' ? 'Accepted. The change is now active.' : 'Rejected. Nothing changed.');
    },
    onError: (error) => {
      queryClient.invalidateQueries({ queryKey: KEY });
      toast.error(error.message || 'Could not send your answer.');
    },
  });

  if (query.isError) return null; // e.g. a team member who may not see kitchen settings
  const pending = query.data?.pending || [];
  const history = query.data?.history || [];
  if (!pending.length && !history.length) return null;

  return (
    <div className="rounded-3xl bg-white border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
        <ShieldQuestion className="w-3.5 h-3.5" /> Requests from KitchenLink
      </p>
      {intro && pending.length > 0 && <p className="text-sm text-stone-700">{intro}</p>}

      {pending.map((r) => (
        <div key={r.id} className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
          <p className="text-sm font-bold text-amber-950">
            {r.kind === 'vendor_type' ? 'KitchenLink proposes a new kitchen type' : r.current_value ? 'Please confirm nationwide events' : 'Invitation: nationwide events'}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-xl bg-white border border-amber-200 px-3 py-1.5">
              <span className="block text-[10px] font-bold uppercase text-stone-400">Now</span>
              <span className="font-bold text-gray-900">{r.current_label}</span>
            </span>
            <ArrowRight className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <span className="rounded-xl bg-white border border-amber-200 px-3 py-1.5">
              <span className="block text-[10px] font-bold uppercase text-stone-400">Proposed</span>
              <span className="font-bold text-gray-900">{r.proposed_label}</span>
            </span>
          </div>
          {r.reason && <p className="text-xs text-amber-900">{`Reason: “${r.reason}”`}</p>}
          <p className="text-xs text-amber-900">
            {r.kind === 'nationwide'
              ? 'Taking part is optional. It only starts if you accept, and you can stop at any time.'
              : 'Your type only changes if you accept.'}{' '}
            {`Asked by ${r.requested_by?.name || 'KitchenLink'} on ${when(r.created_at)}${r.expires_at ? `, answer by ${when(r.expires_at)}` : ''}.`}
          </p>
          <input
            type="text"
            maxLength={300}
            value={notes[r.id] || ''}
            onChange={(event) => setNotes((all) => ({ ...all, [r.id]: event.target.value }))}
            placeholder="A note for KitchenLink (optional)"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-amber-200 bg-white focus:border-[#542813] outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: r.id, decision: 'accept' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white text-xs font-bold disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" /> Accept
            </button>
            <button
              type="button"
              disabled={answer.isPending}
              onClick={() => answer.mutate({ id: r.id, decision: 'reject' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-700 disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" /> Reject
            </button>
          </div>
        </div>
      ))}

      {history.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowHistory((v) => !v)} className="text-xs font-bold text-[#6d391d] underline">
            {showHistory ? 'Hide past requests' : `Past requests (${history.length})`}
          </button>
          {showHistory && (
            <ul className="mt-2 divide-y divide-stone-100 text-xs">
              {history.map((r) => (
                <li key={r.id} className="py-2 flex items-start justify-between gap-3">
                  <span className="text-stone-700">
                    {historyLine(r)}
                    {r.response_note ? <span className="block text-stone-500">“{r.response_note}”</span> : null}
                  </span>
                  <span className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${(STATUS_LOOK[r.status] || STATUS_LOOK.expired).tone}`}>
                      {(STATUS_LOOK[r.status] || STATUS_LOOK.expired).label}
                    </span>
                    <span className="text-[10px] text-stone-400">{when(r.responded_at || r.created_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
