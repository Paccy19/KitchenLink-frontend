import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, PartyPopper, Armchair, Users, Clock } from 'lucide-react';
import { kitchenApi } from '../../api/kitchenApi';
import { PageHeader, Card, Badge, ErrorNote, Empty, Loading, Field, inputClass, money, useLoad } from '../../components/vendor-dashboard/ops/ui';

const kigaliDay = (offsetDays = 0) => new Date(Date.now() + 2 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);
const dayKey = (value) => new Date(new Date(value).getTime() + 2 * 3600000).toISOString().slice(0, 10);
const dayLabel = (key) =>
  new Date(`${key}T12:00:00+02:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Kigali' });
const time = (value) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' });
const since = (value) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
const STATUS_LABEL = { pending: 'To confirm', confirmed: 'Confirmed', booked: 'Confirmed', arrived: 'Arrived', seated: 'Seated' };
const ORDER_LABEL = { placed: 'New', confirmed: 'Accepted', accepted: 'Accepted', preparing: 'Being prepared', ready: 'Ready', assigned: 'On its way', picked_up: 'On its way', out_for_delivery: 'On its way' };
const STATUS_TONE = { pending: 'amber', confirmed: 'emerald', booked: 'emerald', arrived: 'blue', seated: 'blue' };

/**
 * Bookings: what is booked and when. Tables in use right now, table bookings
 * with their exact time, and big events with their exact date, day by day.
 * Whoever is in charge is reminded before each one (an hour before a table
 * booking by default, a day before an event).
 */
export default function VendorBookingsPage() {
  const [from, setFrom] = useState(kigaliDay(0));
  const [to, setTo] = useState(kigaliDay(30));
  const { data, error, loading } = useLoad(() => kitchenApi.bookings({ from, to }), [from, to], { intervalMs: 60000 });

  // One list per day: table bookings and events together, in time order.
  const days = useMemo(() => {
    const rows = [
      ...(data?.reservations || []).map((r) => ({ kind: 'table', at: r.starts_at, r })),
      ...(data?.events || []).map((e) => ({ kind: 'event', at: e.event_at, e })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at));
    const map = new Map();
    for (const row of rows) {
      const key = dayKey(row.at);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    return [...map.entries()];
  }, [data]);

  if (loading && !data) return <Loading />;
  const sections = data?.sections || {};
  return (
    <div className="space-y-5">
      <PageHeader
        title="Bookings"
        subtitle="Tables in use now, booked tables and big events, with their exact times. You are reminded an hour before a table and a day before an event."
      />
      <ErrorNote message={error} />

      {sections.tables && (
        <Card>
          <p className="font-black text-gray-900 flex items-center gap-2"><Armchair className="w-4 h-4 text-[#6d391d]" /> {`Tables in use now (${data.tables_in_use.length})`}</p>
          {!data.tables_in_use.length ? (
            <p className="text-sm text-stone-500 mt-2">No table is in use right now.</p>
          ) : (
            <div className="grid gap-2 mt-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.tables_in_use.map((t) => (
                <div key={t.session_id} className="rounded-2xl border border-stone-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-black">{t.table.label}</p>
                    {t.booked && <Badge tone="emerald">Booked</Badge>}
                  </div>
                  <p className="text-xs text-stone-500 mt-1 flex flex-wrap gap-x-3">
                    <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {since(t.since)}</span>
                    {t.guests && <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {t.guests}</span>}
                    {t.customer_name && <span>{t.customer_name}</span>}
                    {t.server_name && <span>Server: {t.server_name}</span>}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card>
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Field label="From"><input className={inputClass} type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><input className={inputClass} type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <p className="text-[11px] text-stone-400 mt-2">
          {[sections.tables && `${data.reservations.length} table booking${data.reservations.length === 1 ? '' : 's'}`, sections.events && `${data.events.length} big event${data.events.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
        </p>
      </Card>

      {!days.length ? (
        <Card><Empty icon={CalendarClock} title="Nothing booked in these dates">Table bookings and big events show here, day by day.</Empty></Card>
      ) : (
        days.map(([key, rows]) => (
          <section key={key} className="space-y-2">
            <p className="text-xs font-black uppercase tracking-wide text-stone-500">{dayLabel(key)}</p>
            {rows.map((row) =>
              row.kind === 'table' ? (
                <Card key={`t${row.r.id}`} className="!p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-lg font-black tabular-nums w-14">{time(row.r.starts_at)}</span>
                    <Armchair className="w-4 h-4 text-[#6d391d]" />
                    <div className="flex-1 min-w-0">
                      <p className="font-black"><span data-no-translate>{row.r.name}</span> · <span>{`${row.r.party_size} ${row.r.party_size === 1 ? 'guest' : 'guests'}`}</span></p>
                      <p className="text-xs text-stone-500">
                        <span>{row.r.table ? `Table ${row.r.table.label}` : 'No table yet'}</span> · <span>{`Until ${time(row.r.ends_at)}`}</span>
                        {row.r.phone ? ` · ${row.r.phone}` : ''}
                        {row.r.special_requests ? <span data-no-translate>{` · ${row.r.special_requests}`}</span> : null}
                      </p>
                    </div>
                    <Badge tone={STATUS_TONE[row.r.status] || 'stone'}>{STATUS_LABEL[row.r.status] || row.r.status}</Badge>
                  </div>
                </Card>
              ) : (
                <Card key={`e${row.e.order_id}`} className="!p-4 border-[#f28c18]/40">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-lg font-black tabular-nums w-14">{time(row.e.event_at)}</span>
                    <PartyPopper className="w-4 h-4 text-[#e07b0c]" />
                    <div className="flex-1 min-w-0">
                      <p className="font-black">{`Big event · ${row.e.guests} guests · ${row.e.package_name || 'Event'}`}</p>
                      <p className="text-xs text-stone-500">
                        {row.e.customer_name || 'Customer'}{row.e.customer_phone ? ` · ${row.e.customer_phone}` : ''} · {row.e.fulfillment === 'pickup' ? 'Customer collects' : row.e.venue || 'Delivered to the venue'}
                      </p>
                      <p className="text-xs mt-1">
                        <Link to={`/vendor-dashboard/orders?order=${row.e.order_id}`} className="font-bold text-[#6d391d]">{row.e.order_number}</Link>
                        {' · '}{money(row.e.total_rwf)}
                        {' · '}
                        {row.e.balance_rwf > 0 ? <span className="text-amber-700">{`Balance ${money(row.e.balance_rwf)} not paid yet`}</span> : <span className="text-emerald-700">Fully paid</span>}
                      </p>
                    </div>
                    <Badge tone="amber">{ORDER_LABEL[row.e.status] || row.e.status}</Badge>
                  </div>
                </Card>
              ),
            )}
          </section>
        ))
      )}
    </div>
  );
}
