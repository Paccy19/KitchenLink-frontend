import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Wallet } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import Can from '../../components/admin-dashboard/Can';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, LoadingBlock, Modal, PageHeader, Select, Textarea, formatDate, formatRwf } from '../../components/admin-dashboard/ui';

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
  requested: 'Waiting for the owner',
  active: 'Car out',
  returned: 'Car returned',
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  completed: 'Done',
  cancelled: 'Cancelled',
  expired: 'Not paid in time',
};

function Bookings() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  // Car rentals are bookings too (CAR_RENTAL.md): `kind` and disputed charges filter them.
  const [kind, setKind] = useState(() => new URLSearchParams(window.location.search).get('kind') || '');
  const [resolving, setResolving] = useState(null);
  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'service-bookings', status, q, kind],
    queryFn: () => adminApi.serviceBookings({ status: status || undefined, q: q || undefined, kind: kind === 'disputed' ? 'rental' : kind || undefined, disputed: kind === 'disputed' ? 'true' : undefined }),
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
        <Select value={kind} onChange={(e) => setKind(e.target.value)} className="max-w-xs" aria-label="Kind">
          <option value="">Services and car rentals</option>
          <option value="service">Services</option>
          <option value="rental">Car rentals</option>
          <option value="disputed">Disputed rental charges</option>
        </Select>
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
                {b.kind === 'rental' && <RentalLine booking={b} />}
              </div>
              <div className="flex items-center gap-2">
                <Badge>{STATUS[b.status] || b.status}</Badge>
                {b.kind === 'rental' && b.status === 'returned' && ['pending', 'disputed'].includes(b.rental?.charges_status) && (
                  <Can permission="neighbour:write"><Button size="sm" onClick={() => setResolving(b)}>Settle the charges</Button></Can>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {resolving && <ResolveCharges booking={resolving} onClose={() => setResolving(null)} />}
    </div>
  );
}

/** A rental's period, deposit and charges at the return, for the admin's list. */
function RentalLine({ booking: b }) {
  const r = b.rental || {};
  return (
    <div className="mt-1 text-xs text-stone-600 space-y-0.5">
      <p>{`Car rental · to ${formatDate(r.return_at)} · deposit ${formatRwf(r.deposit_rwf)}`}{r.vehicle?.registration ? <> · <span data-no-translate>{r.vehicle.registration}</span></> : null}</p>
      {(r.extra_charges || []).length > 0 && <p>{`Extra charges ${formatRwf(r.extra_charges_rwf)}: `}<span data-no-translate>{r.extra_charges.map((c) => `${c.label} ${formatRwf(c.amount_rwf)}`).join(', ')}</span></p>}
      {r.dispute?.note && <p className="text-red-700">Customer disputes: <span data-no-translate>{r.dispute.note}</span></p>}
      {r.resolution?.note && <p>KitchenLink decided: <span data-no-translate>{r.resolution.note}</span></p>}
      {r.deposit_refund_rwf != null && <p>{`Deposit back: ${formatRwf(r.deposit_refund_rwf)}`}</p>}
    </div>
  );
}

function ResolveCharges({ booking: b, onClose }) {
  const client = useQueryClient();
  const [amount, setAmount] = useState(String(b.rental?.extra_charges_rwf || 0));
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: () => adminApi.resolveRentalCharges(b.id, { charges_rwf: Number(amount) || 0, note }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['admin', 'service-bookings'] }); onClose(); },
  });
  return (
    <Modal
      open
      title={`Settle ${b.reference}`}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={save.isPending || note.trim().length < 3} onClick={() => save.mutate()}>Settle</Button></>}
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-600">{`The owner asked for ${formatRwf(b.rental?.extra_charges_rwf)} from the deposit. The owner keeps what you set here; the rest of the deposit goes back to the customer.`}</p>
        <Field label="The owner keeps (RWF)"><Input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" /></Field>
        <Field label="Why? Both sides see it."><Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={3} /></Field>
        <ErrorNote error={save.error} />
      </div>
    </Modal>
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
