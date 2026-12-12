import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CarFront, Flag, Route, Wallet } from 'lucide-react';
import { adminTaxiApi } from '../../api/taxiApi';
import Can from '../../components/admin-dashboard/Can';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, LoadingBlock, Modal, PageHeader, Select, StatCard, Textarea, formatDate, formatRwf } from '../../components/admin-dashboard/ui';
import AdminTaxiDriversPage from './AdminTaxiDriversPage';

/**
 * TAXI administration (one page per tab): overview, journeys, bookings and
 * disputes, safety reports, driver payouts, and driver verification.
 */
export default function AdminTaxiPages({ tab = 'overview' }) {
  if (tab === 'journeys') return <Journeys />;
  if (tab === 'bookings') return <Bookings />;
  if (tab === 'reports') return <Reports />;
  if (tab === 'payouts') return <Payouts />;
  if (tab === 'drivers') return <AdminTaxiDriversPage />;
  return <Overview />;
}

function Overview() {
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'taxi', 'overview'], queryFn: adminTaxiApi.overview, refetchInterval: 30000 });
  if (isPending) return <LoadingBlock />;
  if (error) return <ErrorNote error={error} />;
  const p = data.policy;
  return (
    <div className="space-y-5">
      <PageHeader title="Taxi" description={data.open ? 'Taxi is open to customers.' : 'Taxi is closed to customers (the server setting TAXI_ENABLED is off).'} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Drivers waiting for review" value={data.drivers.pending || 0} icon={CarFront} tone="amber" />
        <StatCard label="Journeys on the road" value={data.journeys.in_progress || 0} icon={Route} />
        <StatCard label="Open disputes" value={data.bookings.disputed || 0} icon={Flag} tone="rose" />
        <StatCard label="Open reports" value={data.open_reports} hint={data.urgent_reports ? `${data.urgent_reports} urgent` : ''} icon={Flag} tone={data.urgent_reports ? 'rose' : 'slate'} />
      </div>
      <Card title="Money">
        <dl className="grid sm:grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-stone-500">Seat payments held</dt><dd className="font-bold">{formatRwf(data.money.held_rwf)}</dd></div>
          <div><dt className="text-xs text-stone-500">Owed to drivers</dt><dd className="font-bold">{formatRwf(data.money.drivers_owed_rwf)}</dd></div>
          <div><dt className="text-xs text-stone-500">Platform fees earned</dt><dd className="font-bold">{formatRwf(data.money.platform_fees_rwf)}</dd></div>
          <div><dt className="text-xs text-stone-500">Collected (mobile money)</dt><dd className="font-bold">{formatRwf(data.money.collected_rwf)}</dd></div>
          <div><dt className="text-xs text-stone-500">Paid out to drivers</dt><dd className="font-bold">{formatRwf(data.money.paid_out_rwf)}</dd></div>
        </dl>
      </Card>
      <Card title="Rules (server settings)">
        <ul className="text-sm text-stone-600 space-y-1">
          <li>Fares: by road distance, with the delivery fee prices (Settings → Delivery fee). Paid in the app.</li>
          <li>Platform fee: {p.platform_fee_percent}% of each fare.</li>
          <li>Free cancellation until {p.free_cancel_minutes} minutes before departure; later, {p.late_cancel_fee_percent}% goes to the driver.</li>
          <li>No-show: {p.no_show_fee_percent}% goes to the driver.</li>
          <li>Disputes can be opened up to {p.dispute_window_hours} hours after a ride.</li>
          <li>Smallest driver payout: {formatRwf(p.min_payout_rwf)}.</li>
        </ul>
      </Card>
    </div>
  );
}

const JOURNEY_STATUSES = ['published', 'in_progress', 'completed', 'cancelled', 'draft'];

function Journeys() {
  const [status, setStatus] = useState('in_progress');
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'taxi', 'journeys', status], queryFn: () => adminTaxiApi.journeys({ status }), refetchInterval: 30000 });
  return (
    <div className="space-y-4">
      <PageHeader title="Journeys" description="Every journey drivers published, with where the car is during a trip." />
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-xs">
        {JOURNEY_STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
      </Select>
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : !data.items.length ? <EmptyState icon={Route} title="No journeys here" /> : (
        <div className="space-y-2">
          {data.items.map((j) => (
            <div key={j.id} className="rounded-2xl border border-stone-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{j.reference} · {j.origin.address || 'Start'} → {j.destination.address || 'Destination'}</p>
                <Badge tone={j.status === 'in_progress' ? 'emerald' : 'slate'}>{j.status}</Badge>
              </div>
              <p className="text-xs text-stone-500">{j.driver.name} ({j.driver.phone}) · {j.vehicle?.plate_number} · leaves {formatDate(j.departure_at)} · {j.seats_available}/{j.seats_total} seats free · {j.price_per_seat_rwf ? `${formatRwf(j.price_per_seat_rwf)} a seat the whole way` : 'not priced'}</p>
              {j.driver_location && <p className="text-xs text-emerald-700">Last position {formatDate(j.driver_location.at)} ({j.driver_location.lat.toFixed(4)}, {j.driver_location.lng.toFixed(4)})</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const BOOKING_STATUSES = ['disputed', 'confirmed', 'picked_up', 'completed', 'no_show', 'cancelled', 'requested'];

function Bookings() {
  const [status, setStatus] = useState('disputed');
  const [open, setOpen] = useState(null);
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'taxi', 'bookings', status], queryFn: () => adminTaxiApi.bookings({ status }), refetchInterval: 30000 });
  return (
    <div className="space-y-4">
      <PageHeader title="Bookings & disputes" description="Passengers' seats. Disputes wait for a decision here." />
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-xs">
        {BOOKING_STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
      </Select>
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : !data.items.length ? <EmptyState icon={Flag} title="Nothing here" /> : (
        <div className="space-y-2">
          {data.items.map((b) => (
            <button key={b.id} type="button" onClick={() => setOpen(b)} className="w-full text-left rounded-2xl border border-stone-200 bg-white p-3 text-sm hover:shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{b.reference} · {b.passenger.name} with {b.driver.name}</p>
                <Badge tone={b.status === 'disputed' ? 'rose' : 'slate'}>{b.status_label}</Badge>
              </div>
              <p className="text-xs text-stone-500">{formatRwf(b.total_rwf)} · {b.payment_method || 'not chosen'} · {b.payment_status}{b.paid_rwf ? ` · paid ${formatRwf(b.paid_rwf)}` : ''}{b.refunded_rwf ? ` · refunded ${formatRwf(b.refunded_rwf)}` : ''}</p>
              {b.dispute && <p className="text-xs text-rose-700">{b.dispute.opened_by} disputes: {b.dispute.reason}</p>}
            </button>
          ))}
        </div>
      )}
      {open && <BookingModal booking={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function BookingModal({ booking: b, onClose }) {
  const client = useQueryClient();
  const [outcome, setOutcome] = useState(b.dispute?.opened_by === 'passenger' ? 'cancelled' : 'completed');
  const [refund, setRefund] = useState('0');
  const [note, setNote] = useState('');
  const resolve = useMutation({
    mutationFn: () => adminTaxiApi.resolve(b.id, { outcome, refund_rwf: Number(refund || 0), note }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['admin', 'taxi'] });
      onClose();
    },
  });
  const refundable = Math.max(0, (b.paid_rwf || 0) - (b.refunded_rwf || 0));
  return (
    <Modal open title={b.reference} onClose={onClose} width="max-w-2xl">
      <div className="space-y-3 text-sm">
        <p>Passenger: <b>{b.passenger.name}</b> ({b.passenger.phone}) · Driver: <b>{b.driver.name}</b> ({b.driver.phone})</p>
        <p>{b.pickup.label || 'Pickup'} → {b.dropoff.label || 'Drop-off'} · {b.seats} seat(s) · {formatRwf(b.total_rwf)}{b.distance_m ? ` · ${(b.distance_m / 1000).toFixed(1)} km` : ''}</p>
        <p>Payment: {b.payment_method || 'not chosen'} · {b.payment_status} · paid {formatRwf(b.paid_rwf)} · fee kept {formatRwf(b.fee_rwf)} · refunded {formatRwf(b.refunded_rwf)} · driver got {formatRwf(b.driver_earning_rwf)}</p>
        {b.rating_by_passenger && <p>Passenger rated {b.rating_by_passenger.stars}★ {b.rating_by_passenger.comment}</p>}
        <Card title="History">
          <ul className="text-xs space-y-1">{b.history.map((h, i) => <li key={i}>{formatDate(h.at)} · {h.by}: {h.note || h.status}</li>)}</ul>
        </Card>
        {b.messages.length > 0 && (
          <Card title="Messages">
            <ul className="text-xs space-y-1 max-h-48 overflow-auto">{b.messages.map((m, i) => <li key={i}><b>{m.from}</b>: {m.body}</li>)}</ul>
          </Card>
        )}
        {b.status === 'disputed' && (
          <Can permission="refunds:write">
            <Card title="Decide the dispute">
              <p className="text-xs text-stone-600 mb-2">{b.dispute.opened_by} says: {b.dispute.reason}</p>
              <div className="grid sm:grid-cols-2 gap-2">
                <Field label="The booking ends as">
                  <Select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                    <option value="completed">Completed (the ride happened)</option>
                    <option value="no_show">No-show (the passenger did not come)</option>
                    <option value="cancelled">Cancelled</option>
                  </Select>
                </Field>
                <Field label={`Refund to the passenger (at most ${formatRwf(refundable)})`}>
                  <Input type="number" min={0} max={refundable} value={refund} onChange={(e) => setRefund(e.target.value)} />
                </Field>
              </div>
              <Field label="Decision (both sides see it)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
              {resolve.error && <ErrorNote error={resolve.error} />}
              <Button disabled={!note.trim() || resolve.isPending} onClick={() => resolve.mutate()}>Decide</Button>
            </Card>
          </Can>
        )}
      </div>
    </Modal>
  );
}

const CATEGORY = { unsafe_driving: 'Unsafe driving', harassment: 'Harassment', wrong_vehicle: 'Wrong car or person', no_show: 'No-show', overcharging: 'Asked for more money', payment: 'Payment', other: 'Other' };

function Reports() {
  const [status, setStatus] = useState('open');
  const client = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'taxi', 'reports', status], queryFn: () => adminTaxiApi.reports({ status }), refetchInterval: 30000 });
  const update = useMutation({
    mutationFn: ({ id, body }) => adminTaxiApi.updateReport(id, body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'taxi'] }),
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Safety reports" description="Reports and SOS alerts from passengers and drivers. Urgent ones first." />
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-xs">
        {['open', 'reviewing', 'resolved'].map((s) => <option key={s} value={s}>{s}</option>)}
      </Select>
      {update.error && <ErrorNote error={update.error} />}
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : !data.items.length ? <EmptyState icon={Flag} title="No reports here" /> : (
        <div className="space-y-2">
          {data.items.map((r) => (
            <div key={r.id} className={`rounded-2xl border p-3 text-sm bg-white ${r.urgent ? 'border-red-300' : 'border-stone-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{r.reference} · {CATEGORY[r.category]} {r.urgent && <Badge tone="rose">Urgent</Badge>}</p>
                <span className="text-xs text-stone-500">{formatDate(r.created_at)}</span>
              </div>
              <p className="text-xs text-stone-500">{r.reporter_role} {r.reporter.name} ({r.reporter.phone}) about {r.about.name} ({r.about.phone}) · booking {r.booking_reference}</p>
              <p className="mt-1">{r.details}</p>
              {r.resolution && <p className="mt-1 text-xs text-emerald-700">Resolution: {r.resolution}</p>}
              {r.status !== 'resolved' && (
                <Can permission="complaints:write">
                  <div className="mt-2 flex gap-2">
                    {r.status === 'open' && <Button size="sm" variant="secondary" onClick={() => update.mutate({ id: r.id, body: { status: 'reviewing' } })}>I'm looking at it</Button>}
                    <Button size="sm" onClick={() => { const resolution = window.prompt('What was done? (the reporter sees it)'); if (resolution) update.mutate({ id: r.id, body: { status: 'resolved', resolution } }); }}>Resolve</Button>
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

function Payouts() {
  const [status, setStatus] = useState('processing');
  const client = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'taxi', 'payouts', status], queryFn: () => adminTaxiApi.payouts({ status }) });
  const act = useMutation({
    mutationFn: ({ id, kind, value }) => (kind === 'complete' ? adminTaxiApi.completePayout(id, value) : adminTaxiApi.failPayout(id, value)),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'taxi'] }),
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Driver payouts" description="Send the money, then record the transfer reference. A payout is never marked sent without it." />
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
                <p className="text-xs text-stone-500">{w.driver?.name} · asked {formatDate(w.created_at)}{w.reference ? ` · ref ${w.reference}` : ''}{w.failure_reason ? ` · ${w.failure_reason}` : ''}</p>
              </div>
              {w.status === 'processing' && (
                <Can permission="payouts:write">
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => { const ref = window.prompt('Transfer reference (e.g. the MoMo transaction id)'); if (ref) act.mutate({ id: w.id, kind: 'complete', value: ref }); }}>Mark sent</Button>
                    <Button size="sm" variant="danger" onClick={() => { const reason = window.prompt('Why did it fail? (the driver sees it)'); if (reason) act.mutate({ id: w.id, kind: 'fail', value: reason }); }}>Failed</Button>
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
