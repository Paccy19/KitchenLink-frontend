import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdmin } from '../../context/AdminContext';
import { adminApi } from '../../api/adminApi';

const dateLabel = (value) => (value ? new Date(value).toLocaleString() : '—');
const amountLabel = (value) => `RWF ${Number(value || 0).toLocaleString('en-US')}`;

export default function AdminHostsPage() {
  const queryClient = useQueryClient();
  const { can } = useAdmin();
  const writable = can('hosts:write');
  const hostsQuery = useQuery({ queryKey: ['admin', 'hosts'], queryFn: () => adminApi.listHosts({}) });
  const eventsQuery = useQuery({ queryKey: ['admin', 'host-events'], queryFn: () => adminApi.listHostEvents({}) });
  const withdrawalsQuery = useQuery({ queryKey: ['admin', 'host-withdrawals'], queryFn: () => adminApi.listHostWithdrawals({}) });

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin', 'hosts'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'host-events'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'host-withdrawals'] }),
  ]);
  const hostStatus = useMutation({ mutationFn: ({ id, body }) => adminApi.setHostStatus(id, body), onSuccess: refresh });
  const verifyEvent = useMutation({ mutationFn: ({ id, body }) => adminApi.verifyHostEvent(id, body), onSuccess: refresh });
  const payoutStatus = useMutation({ mutationFn: ({ id, body }) => adminApi.setHostWithdrawalStatus(id, body), onSuccess: refresh });

  const setStatus = (host, status) => {
    let reason = '';
    if (status === 'rejected' || status === 'suspended') {
      reason = window.prompt(status === 'rejected' ? 'Why is this application not approved? The applicant sees this.' : 'Why is this host paused?');
      if (reason === null) return;
      reason = reason.trim();
      if (status === 'rejected' && !reason) {
        window.alert('Write a reason so the applicant knows what to fix.');
        return;
      }
    }
    hostStatus.mutate({ id: host.id, body: { status, reason } });
  };

  const verify = (event) => {
    const raw = window.prompt('Confirm actual attendance:', String(event.actual_attendance ?? event.expected_attendance));
    if (raw === null) return;
    const actual_attendance = Number(raw);
    if (!Number.isInteger(actual_attendance) || actual_attendance < 0) {
      window.alert('Attendance must be a whole number of zero or more.');
      return;
    }
    verifyEvent.mutate({ id: event.id, body: { actual_attendance } });
  };

  const processWithdrawal = (withdrawal, status) => {
    const text = window.prompt(status === 'completed' ? 'Payment reference (optional):' : 'Reason for failure:');
    if (text === null) return;
    payoutStatus.mutate({
      id: withdrawal.id,
      body: status === 'completed' ? { status, reference: text } : { status, reason: text },
    });
  };

  const loadError = hostsQuery.error || eventsQuery.error || withdrawalsQuery.error;
  const mutationError = hostStatus.error || verifyEvent.error || payoutStatus.error;

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-black uppercase tracking-widest text-[#8a5a3c]">Partnerships</p>
        <h1 className="mt-1 text-2xl font-black text-gray-900">Hosts &amp; events</h1>
        <p className="mt-1 text-sm text-stone-500">Review host applications, verify completed events and process host payouts.</p>
      </header>

      {(loadError || mutationError) && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {(loadError || mutationError)?.message || 'Could not load host administration data.'}
        </p>
      )}

      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="font-black text-gray-900">Host applications</h2>
        {hostsQuery.isLoading ? <p className="py-4 text-sm text-stone-500">Loading hosts…</p> : (
          <div className="mt-3 divide-y divide-stone-100">
            {(hostsQuery.data?.hosts || []).map((host) => (
              <article key={host.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-gray-900">{host.name}</p>
                  <p className="text-xs text-stone-500">{host.phone} · {host.location || 'Location not provided'}</p>
                  <p className="mt-1 text-xs capitalize text-stone-500">{host.status}{host.rejection_reason ? ` · ${host.rejection_reason}` : ''}</p>
                </div>
                {writable && (
                  <div className="flex flex-wrap gap-2">
                    {host.status !== 'approved' && <button type="button" onClick={() => setStatus(host, 'approved')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Approve</button>}
                    {host.status === 'pending' && <button type="button" onClick={() => setStatus(host, 'rejected')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Reject</button>}
                    {host.status === 'approved' && <button type="button" onClick={() => setStatus(host, 'suspended')} className="rounded-lg border border-amber-200 px-3 py-2 text-xs font-bold text-amber-800">Suspend</button>}
                  </div>
                )}
              </article>
            ))}
            {!hostsQuery.data?.hosts?.length && <p className="py-4 text-sm text-stone-500">No host applications.</p>}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="font-black text-gray-900">Event verification</h2>
        {eventsQuery.isLoading ? <p className="py-4 text-sm text-stone-500">Loading events…</p> : (
          <div className="mt-3 divide-y divide-stone-100">
            {(eventsQuery.data?.events || []).map((event) => (
              <article key={event.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-gray-900">{event.title}</p>
                  <p className="text-xs text-stone-500">{event.host_name || 'Host'} at {event.vendor_name || 'restaurant'} · {dateLabel(event.scheduled_for)} · expected {event.expected_attendance} guests</p>
                  <p className="mt-1 text-xs capitalize text-stone-500">{event.status}{event.actual_attendance != null ? ` · actual ${event.actual_attendance}` : ''}</p>
                </div>
                {writable && event.status === 'completed_pending_verification' && (
                  <button type="button" onClick={() => verify(event)} className="rounded-lg bg-[#542813] px-3 py-2 text-xs font-bold text-white">Verify completion</button>
                )}
              </article>
            ))}
            {!eventsQuery.data?.events?.length && <p className="py-4 text-sm text-stone-500">No host events.</p>}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="font-black text-gray-900">Host withdrawals</h2>
        {withdrawalsQuery.isLoading ? <p className="py-4 text-sm text-stone-500">Loading withdrawals…</p> : (
          <div className="mt-3 divide-y divide-stone-100">
            {(withdrawalsQuery.data?.withdrawals || []).map((withdrawal) => (
              <article key={withdrawal.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-gray-900">{withdrawal.host_name || 'Host'} · {amountLabel(withdrawal.amount_rwf)} · {withdrawal.method === 'mobile_money' ? 'Mobile money' : withdrawal.method}</p>
                  <p className="text-xs text-stone-500">{withdrawal.account_name || 'Account name not provided'} · {withdrawal.account_number || 'No account number'}</p>
                  <p className="mt-1 text-xs capitalize text-stone-500">{withdrawal.status} · {dateLabel(withdrawal.created_at)}</p>
                </div>
                {writable && withdrawal.status === 'processing' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => processWithdrawal(withdrawal, 'completed')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Mark paid</button>
                    <button type="button" onClick={() => processWithdrawal(withdrawal, 'failed')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Fail payout</button>
                  </div>
                )}
              </article>
            ))}
            {!withdrawalsQuery.data?.withdrawals?.length && <p className="py-4 text-sm text-stone-500">No host withdrawals.</p>}
          </div>
        )}
      </section>
    </main>
  );
}
