import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Wallet } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import Can from '../../components/admin-dashboard/Can';
import { Badge, Button, EmptyState, ErrorNote, Input, LoadingBlock, PageHeader, Select, formatDate, formatRwf } from '../../components/admin-dashboard/ui';

/**
 * My Neighbour nearby services for admins: every booking (who, when, money)
 * and provider payouts, which are only marked sent with the transfer reference.
 * Refunds for these bookings appear on the normal Refunds page.
 */
export default function AdminNeighbourServicesPage({ tab = 'bookings' }) {
  return tab === 'payouts' ? <Payouts /> : <Bookings />;
}

const STATUS = {
  quote_requested: 'Waiting for a price',
  quoted: 'Price sent',
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  completed: 'Done',
  cancelled: 'Cancelled',
  expired: 'Not paid in time',
};

function Bookings() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'service-bookings', status, q],
    queryFn: () => adminApi.serviceBookings({ status: status || undefined, q: q || undefined }),
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Service bookings" description="Nearby services booked in My Neighbour. Money is held until the job is done, then the provider is paid minus the platform fee." />
      <div className="flex flex-wrap gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-xs">
          <option value="">All</option>
          {Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        <Input value={q} onChange={(e) => setQ(e.target.value.slice(0, 40))} placeholder="Reference or service" className="max-w-xs" />
      </div>
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : !data.items.length ? <EmptyState icon={CalendarCheck} title="No bookings" /> : (
        <div className="space-y-2">
          {data.items.map((b) => (
            <div key={b.id} className="rounded-2xl border border-stone-200 bg-white p-3 text-sm flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold"><span data-no-translate>{b.service.name}</span> · {b.reference}</p>
                <p className="text-xs text-stone-500">
                  {formatDate(b.starts_at)} · <span data-no-translate>{b.customer?.display_name}</span> → <span data-no-translate>{b.provider?.display_name}</span> · {formatRwf(b.price_rwf)}
                  {b.provider_earning_rwf ? ` · provider ${formatRwf(b.provider_earning_rwf)} · fee ${formatRwf(b.platform_fee_rwf)}` : ''}
                  {b.refunded_rwf ? ` · refunded ${formatRwf(b.refunded_rwf)}` : ''}
                </p>
              </div>
              <Badge>{STATUS[b.status] || b.status}</Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Payouts() {
  const [status, setStatus] = useState('processing');
  const client = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'service-payouts', status], queryFn: () => adminApi.servicePayouts({ status }) });
  const act = useMutation({
    mutationFn: ({ id, kind, value }) => (kind === 'complete' ? adminApi.completeServicePayout(id, value) : adminApi.failServicePayout(id, value)),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'service-payouts'] }),
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Service provider payouts" description="Send the money, then record the transfer reference. A payout is never marked sent without it." />
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-xs">
        {['processing', 'completed', 'failed'].map((s) => <option key={s} value={s}>{s === 'processing' ? 'To send' : s}</option>)}
      </Select>
      {act.error && <ErrorNote error={act.error} />}
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : !data.items.length ? <EmptyState icon={Wallet} title="Nothing here" /> : (
        <div className="space-y-2">
          {data.items.map((w) => (
            <div key={w.id} className="rounded-2xl border border-stone-200 bg-white p-3 text-sm flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold">{formatRwf(w.amount_rwf)} to {w.phone}</p>
                <p className="text-xs text-stone-500"><span data-no-translate>{w.provider?.display_name}</span> · asked {formatDate(w.created_at)}{w.reference ? ` · ref ${w.reference}` : ''}{w.failure_reason ? ` · ${w.failure_reason}` : ''}</p>
              </div>
              {w.status === 'processing' && (
                <Can permission="payouts:write">
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => { const ref = window.prompt('Transfer reference (e.g. the MoMo transaction id)'); if (ref) act.mutate({ id: w.id, kind: 'complete', value: ref }); }}>Mark sent</Button>
                    <Button size="sm" variant="danger" onClick={() => { const reason = window.prompt('Why did it fail? (the provider sees it)'); if (reason) act.mutate({ id: w.id, kind: 'fail', value: reason }); }}>Failed</Button>
                  </div>
                </Can>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
