import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { vendorApi } from '../../api/vendorApi';
import { useVendor } from '../../context/VendorContext';
import { formatRwf } from '../../api/normalize';

const dateLabel = (value) => (value ? new Date(value).toLocaleString() : '—');
const PARTNER_STATUS = {
  pending_host: 'Waiting for the host',
  pending_vendor: 'Wants to partner with you',
  active: 'Active',
  rejected: 'Declined',
  cancelled: 'Ended',
  suspended: 'Paused',
};
const EVENT_STATUS = {
  proposed: 'Sent',
  pending_restaurant_approval: 'Waiting for you',
  approved: 'Approved',
  scheduled: 'Scheduled',
  completed_pending_verification: 'Done · KitchenLink is checking',
  verified: 'Verified',
  cancelled: 'Cancelled',
  disputed: 'Under review',
};
const EARNING_STATUS = { pending: 'Order not finished yet', available: 'Owed to the host', paid: 'Paid to the host', reversed: 'Reversed (refund)', approved: 'Approved', disputed: 'Under review' };

export default function VendorHostsPage() {
  const queryClient = useQueryClient();
  const { isKitchenAdmin } = useVendor();
  const [search, setSearch] = useState('');
  const [terms, setTerms] = useState({ referral_type: 'percent', referral_amount: '10', event_type: 'none', event_amount: '0' });
  const partnerships = useQuery({ queryKey: ['vendor-host', 'partnerships'], queryFn: vendorApi.hostPartnerships });
  const events = useQuery({ queryKey: ['vendor-host', 'events'], queryFn: vendorApi.hostEvents });
  const earnings = useQuery({ queryKey: ['vendor-host', 'earnings'], queryFn: vendorApi.hostEarnings, enabled: isKitchenAdmin });
  const candidates = useQuery({
    queryKey: ['vendor-host', 'candidates', search],
    queryFn: () => vendorApi.hostCandidates(search),
    enabled: isKitchenAdmin && search.trim().length >= 2,
  });
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['vendor-host', 'partnerships'] }),
    queryClient.invalidateQueries({ queryKey: ['vendor-host', 'events'] }),
    queryClient.invalidateQueries({ queryKey: ['vendor-host', 'earnings'] }),
  ]);
  const invite = useMutation({ mutationFn: (hostId) => vendorApi.inviteHost(hostId, terms), onSuccess: refresh });
  const accept = useMutation({ mutationFn: vendorApi.acceptHostPartnership, onSuccess: refresh });
  const decline = useMutation({ mutationFn: vendorApi.declineHostPartnership, onSuccess: refresh });
  const eventAction = useMutation({
    mutationFn: ({ eventId, action, body }) => vendorApi.hostEventAction(eventId, action, body),
    onSuccess: refresh,
  });
  const error = partnerships.error || events.error || candidates.error || invite.error || accept.error || decline.error || eventAction.error;

  if (!isKitchenAdmin) {
    return <main className="p-6"><p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Only a kitchen administrator can manage host partnerships and events.</p></main>;
  }

  const actOnEvent = (event, action) => {
    if (action !== 'complete') {
      if (!window.confirm(`${action === 'approve' ? 'Approve' : 'Reject'} "${event.title}"?`)) return;
      eventAction.mutate({ eventId: event.id, action });
      return;
    }
    const raw = window.prompt('Actual attendance:', String(event.expected_attendance));
    if (raw === null) return;
    const actual_attendance = Number(raw);
    if (!Number.isInteger(actual_attendance) || actual_attendance < 0) {
      window.alert('Attendance must be a whole number of zero or more.');
      return;
    }
    eventAction.mutate({ eventId: event.id, action, body: { actual_attendance } });
  };

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-black uppercase tracking-widest text-[#8a5a3c]">Kitchen administration</p>
        <h1 className="mt-1 text-2xl font-black text-gray-900">Hosts &amp; partnerships</h1>
      </header>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error.message || 'Could not update host details.'}</p>}

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-black">Invite an approved host</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-bold text-stone-600">Referral terms
            <select value={terms.referral_type} onChange={(event) => setTerms((current) => ({ ...current, referral_type: event.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm">
              <option value="percent">Percent</option><option value="fixed">Fixed RWF</option>
            </select>
          </label>
          <label className="text-xs font-bold text-stone-600">Referral amount
            <input type="number" min="0" max={terms.referral_type === 'percent' ? 100 : undefined} value={terms.referral_amount} onChange={(event) => setTerms((current) => ({ ...current, referral_amount: event.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm" />
          </label>
          <label className="text-xs font-bold text-stone-600">Event compensation
            <select value={terms.event_type} onChange={(event) => setTerms((current) => ({ ...current, event_type: event.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm">
              <option value="none">None</option><option value="fixed">Fixed</option><option value="attendance">Per attendee</option><option value="percent">Per attendee amount</option>
            </select>
          </label>
          {terms.event_type !== 'none' && <label className="text-xs font-bold text-stone-600">Event amount (RWF)
            <input type="number" min="0" value={terms.event_amount} onChange={(event) => setTerms((current) => ({ ...current, event_amount: event.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm" />
          </label>}
        </div>
        <form onSubmit={(event) => { event.preventDefault(); setSearch(new FormData(event.currentTarget).get('search').toString().trim()); }} className="mt-4 flex gap-2">
          <input name="search" minLength="2" required placeholder="Search approved hosts" className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm" />
          <button className="rounded-xl border px-4 py-2 text-sm font-bold">Search</button>
        </form>
        <div className="mt-3 divide-y divide-stone-100">
          {(candidates.data?.hosts || []).map((host) => (
            <div key={host.id} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0 truncate text-sm font-bold">{host.name}<span className="ml-2 font-normal text-stone-500">{host.location}</span></span>
              <button type="button" disabled={invite.isPending} onClick={() => invite.mutate(host.id)} className="shrink-0 rounded-lg bg-[#542813] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Invite</button>
            </div>
          ))}
          {candidates.isFetching && <p className="py-3 text-sm text-stone-500">Searching…</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-black">Partnership requests</h2>
        <div className="mt-3 divide-y divide-stone-100">
          {(partnerships.data?.partnerships || []).map((partnership) => (
            <article key={partnership.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="flex-1 text-sm">
                <p className="font-bold"><span data-no-translate>{partnership.host_name || 'Host'}</span></p>
                <p className="text-xs text-stone-500">{PARTNER_STATUS[partnership.status] || partnership.status} · {partnership.terms?.referral_type === 'fixed' ? `${formatRwf(partnership.terms?.referral_amount)} per order` : `${partnership.terms?.referral_amount ?? 0}% of each order`}</p>
              </div>
              {partnership.status === 'pending_vendor' && (
                <div className="flex gap-2">
                  <button type="button" disabled={accept.isPending} onClick={() => accept.mutate(partnership.id)} className="rounded-lg bg-[#542813] px-3 py-2 text-xs font-bold text-white">Accept</button>
                  <button type="button" disabled={decline.isPending} onClick={() => { if (window.confirm(`Decline ${partnership.host_name || 'this host'}?`)) decline.mutate(partnership.id); }} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Decline</button>
                </div>
              )}
            </article>
          ))}
          {!partnerships.isLoading && !partnerships.data?.partnerships?.length && <p className="py-3 text-sm text-stone-500">No partnerships yet.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-black">Host event proposals</h2>
        <div className="mt-3 divide-y divide-stone-100">
          {(events.data?.events || []).map((event) => (
            <article key={event.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{event.title}</p>
                <p className="text-xs text-stone-500"><span data-no-translate>{event.host_name}</span> · {dateLabel(event.scheduled_for)} · {event.expected_attendance} expected · {EVENT_STATUS[event.status] || event.status}</p>
              </div>
              {event.status === 'pending_restaurant_approval' && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => actOnEvent(event, 'approve')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Approve</button>
                  <button type="button" onClick={() => actOnEvent(event, 'reject')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Reject</button>
                </div>
              )}
              {['approved', 'scheduled'].includes(event.status) && <button type="button" onClick={() => actOnEvent(event, 'complete')} className="rounded-lg border px-3 py-2 text-xs font-bold">Report complete</button>}
            </article>
          ))}
          {!events.isLoading && !events.data?.events?.length && <p className="py-3 text-sm text-stone-500">No host events.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-black">What hosts earned from you</h2>
        <p className="mt-1 text-xs text-stone-500">Hosts are paid from your KitchenLink balance when they earn. If it is short, the rest comes from your next earnings.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Paid from your balance</p><p className="font-black">{formatRwf(earnings.data?.summary?.paid_from_balance_rwf)}</p></div>
          <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Still to pay</p><p className="font-black">{formatRwf(earnings.data?.summary?.owed_rwf)}</p></div>
          <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Customers hosts sent ({earnings.data?.summary?.referral_count ?? 0})</p><p className="font-black">{formatRwf(earnings.data?.summary?.referral_rwf)}</p></div>
          <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">Events ({earnings.data?.summary?.events_count ?? 0})</p><p className="font-black">{formatRwf(earnings.data?.summary?.events_rwf)}</p></div>
        </div>
        <div className="mt-3 divide-y divide-stone-100">
          {(earnings.data?.earnings || []).slice(0, 50).map((earning) => (
            <p key={earning.id || earning._id} className="py-2 text-sm">
              <span data-no-translate>{earning.host_name || 'Host'}</span> · {earning.source_type === 'customer_referral' ? 'Customer sent' : 'Event'} · <b>{formatRwf(earning.amount_rwf)}</b> · {EARNING_STATUS[earning.status] || earning.status}
            </p>
          ))}
          {!earnings.isLoading && !earnings.data?.earnings?.length && <p className="py-3 text-sm text-stone-500">No host earnings yet.</p>}
        </div>
      </section>
    </main>
  );
}
