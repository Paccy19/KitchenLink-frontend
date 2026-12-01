import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Armchair, CheckCircle2, ChefHat, Minus, NotebookPen, Plus, QrCode, Search, Smartphone, Trash2, UserRound } from 'lucide-react';
import { kitchenApi } from '../../api/kitchenApi';
import { PageHeader, Card, Button, Badge, ErrorNote, Empty, Loading, Modal, inputClass, money, minutesAgo, useLoad } from '../../components/vendor-dashboard/ops/ui';

// How each seat looks: the server sees at a glance who is where and what stage they are at.
const SEAT_TONE = {
  available: 'emerald',
  occupied: 'blue',
  order_placed: 'stone',
  preparing: 'amber',
  ready: 'red',
  served: 'brown',
  payment_pending: 'amber',
  paid: 'emerald',
  unavailable: 'stone',
};
const METHOD = { qr: 'Own phone (QR)', manual: 'Own phone (typed seat)', waiter: 'Ordered with a server' };
const ITEM_TONE = { pending: 'stone', waiting_collection: 'red', collected: 'blue', served: 'emerald', handed_over: 'emerald', cancelled: 'stone' };

/** A one-time submission key: the same order sent twice (double tap, retry) is created once. */
const newSubmissionKey = () => {
  const random = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  return `w-${random}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
};

/**
 * Take customer order: for a guest without a phone (or who'd rather ask),
 * the server picks the table, the guest's own seat, and enters the order
 * from the restaurant's menu. It becomes that seat's order and bill, like
 * the guest had ordered themselves.
 */
export default function VendorTakeOrderPage() {
  const [params, setParams] = useSearchParams();
  const tableId = params.get('table') || '';
  const seatNumber = Number(params.get('seat')) || null;
  const floor = useLoad(() => kitchenApi.waiterTables(), [], { intervalMs: 15000 });
  const seats = useLoad(() => (tableId ? kitchenApi.waiterSeats(tableId) : Promise.resolve(null)), [tableId], { intervalMs: 8000 });
  const [sent, setSent] = useState(null);

  const choose = (next) => {
    const merged = { table: tableId, seat: seatNumber ? String(seatNumber) : '', ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([, v]) => v)), { replace: true });
    setSent(null);
  };
  const tables = floor.data?.tables || [];
  const view = seats.data && seats.data.table.id === tableId ? seats.data : null;
  const seat = view?.seats.find((s) => s.seat_number === seatNumber) || null;

  return (
    <div className="space-y-5 pb-28 lg:pb-0">
      <PageHeader title="Take customer order" subtitle="For guests ordering through you: pick their table and seat, then their dishes." />
      <ErrorNote message={floor.error} />
      {sent && <SentBanner sent={sent} onDismiss={() => setSent(null)} />}

      <Card className="!p-4 space-y-3">
        <StepTitle n={1} title="Table" />
        {floor.loading && !floor.data ? (
          <Loading />
        ) : !tables.length ? (
          <Empty icon={ChefHat} title="No tables yet">Tables with seats appear here once the kitchen adds them.</Empty>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2">
            {tables.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => choose({ table: t.id, seat: '' })}
                className={`rounded-2xl border px-2 py-2.5 text-left transition ${tableId === t.id ? 'bg-[#2b1206] text-white border-[#2b1206] shadow-md' : 'bg-white border-stone-200 hover:border-stone-300'} ${t.can_order ? '' : 'opacity-60'}`}
              >
                <span className="block font-black text-sm truncate">{t.label}</span>
                <span className={`block text-[10px] font-semibold ${tableId === t.id ? 'text-white/70' : 'text-stone-500'}`}>
                  {t.seats ? `${t.seats_taken}/${t.seats} seated` : 'No seats'}
                </span>
                <span className={`block text-[10px] truncate ${tableId === t.id ? 'text-white/60' : 'text-stone-400'}`}>
                  {t.mine ? 'Your table' : t.server ? t.server.name : 'No server yet'}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {tableId && (
        <Card className="!p-4 space-y-3">
          <StepTitle n={2} title={view ? `Seat at ${view.table.label}` : 'Seat'} />
          <ErrorNote message={seats.error} />
          {!view ? (
            <Loading />
          ) : !view.seats.length ? (
            <p className="text-sm text-stone-500">{view.table.label} has no seats. Set its number of seats on the Tables page first.</p>
          ) : (
            <>
              {!view.can_order && (
                <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {view.table.label} is looked after by {view.server?.name || 'another server'}. Ask a supervisor to give it to you before ordering here.
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {view.seats.map((s) => (
                  <SeatCard key={s.seat_number} seat={s} selected={s.seat_number === seatNumber} onClick={() => choose({ seat: String(s.seat_number) })} />
                ))}
              </div>
              {seat && <SeatDetails seat={seat} tableLabel={view.table.label} />}
            </>
          )}
        </Card>
      )}

      {tableId && seat && view && (
        <OrderBuilder
          key={`${tableId}|${seat.seat_number}`}
          tableId={tableId}
          tableLabel={view.table.label}
          seat={seat}
          disabled={!view.can_order || !seat.is_active}
          onSent={(result) => {
            setSent(result);
            seats.reload();
            floor.reload();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSeatChanged={() => seats.reload()}
        />
      )}
    </div>
  );
}

function StepTitle({ n, title }) {
  return (
    <p className="font-black text-gray-900 flex items-center gap-2">
      <span className="w-6 h-6 rounded-full bg-[#2b1206] text-white text-xs flex items-center justify-center">{n}</span>
      {title}
    </p>
  );
}

function SentBanner({ sent, onDismiss }) {
  return (
    <div className="kl-rise rounded-3xl bg-emerald-50 border border-emerald-200 px-5 py-4 flex items-start gap-3" role="status">
      <CheckCircle2 className="w-6 h-6 text-emerald-600 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-black text-emerald-900">
          {sent.already_submitted ? 'Already sent' : 'Sent to the kitchen'} · {sent.order.table_label}, seat {sent.order.seat_number}
        </p>
        <p className="text-sm text-emerald-800">
          {sent.order.order_number} · {money(sent.order.total_rwf)} · {sent.order.items.reduce((n, i) => n + i.quantity, 0)} items. Each department got its part.
        </p>
      </div>
      <button type="button" onClick={onDismiss} className="text-xs font-bold text-emerald-800 hover:underline">OK</button>
    </div>
  );
}

function SeatCard({ seat, selected, onClick }) {
  const disabled = !seat.is_active;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`rounded-2xl border p-3 text-left transition disabled:cursor-not-allowed ${selected ? 'border-[#2b1206] ring-2 ring-[#2b1206]/20 bg-[#fdfaf6]' : 'border-stone-200 bg-white hover:border-stone-300'} ${disabled ? 'opacity-50' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-black text-gray-900 flex items-center gap-1"><Armchair className="w-4 h-4 text-[#8a5332]" /> Seat {seat.seat_number}</span>
        <Badge tone={SEAT_TONE[seat.status]}>{seat.status_label}</Badge>
      </div>
      <p className="text-[11px] text-stone-500 mt-1.5 truncate">
        {seat.customer_session_id ? seat.guest_name || 'Guest' : 'Nobody yet'}
        {seat.assignment_method ? ` · ${seat.assignment_method === 'waiter' ? 'with a server' : 'own phone'}` : ''}
      </p>
      {seat.balance_rwf > 0 && <p className="text-[11px] font-bold text-[#6d391d] mt-0.5">{money(seat.balance_rwf)} to pay</p>}
    </button>
  );
}

/** What this seat's guest has ordered so far, how far each dish is, and what they owe. */
function SeatDetails({ seat, tableLabel }) {
  if (!seat.customer_session_id) {
    return (
      <p className="text-sm text-stone-600 bg-[#faf6f2] border border-[#ebd7c5] rounded-2xl px-4 py-3">
        Seat {seat.seat_number} at {tableLabel} is free. Sending an order starts this guest's own seat and bill.
      </p>
    );
  }
  const Icon = seat.assignment_method === 'waiter' ? UserRound : seat.assignment_method === 'qr' ? QrCode : Smartphone;
  return (
    <div className="rounded-2xl border border-stone-200 bg-[#fdfaf6] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-black text-gray-900 flex items-center gap-1.5">
          <Icon className="w-4 h-4 text-[#8a5332]" /> {seat.guest_name || 'Guest'} · seat {seat.seat_number}
        </p>
        <span className="text-xs text-stone-500">{METHOD[seat.assignment_method] || ''}{seat.started_at ? ` · since ${minutesAgo(seat.started_at)}` : ''}</span>
      </div>
      <p className="text-xs text-stone-600">
        New items go on this guest's own bill.{' '}
        {seat.balance_rwf > 0 ? <b className="text-[#6d391d]">{money(seat.balance_rwf)} still to pay.</b> : seat.paid_rwf > 0 ? <b className="text-emerald-700">Paid {money(seat.paid_rwf)}.</b> : null}
        {seat.payment_status === 'staff_reconciliation_required' && <span className="text-amber-800"> The cashier needs to check this bill.</span>}
      </p>
      {seat.orders.length > 0 && (
        <div className="space-y-2">
          {seat.orders.map((o) => (
            <div key={o.id} className="rounded-xl bg-white border border-stone-200/80 px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-gray-900">{o.order_number}</span>
                <span className="text-stone-500">{o.status_label} · {money(o.total_rwf)}{o.placed_by ? ` · by ${o.placed_by}` : ' · own phone'}</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {o.items.map((item, i) => (
                  <Badge key={i} tone={ITEM_TONE[item.service_status] || 'stone'}>
                    {item.quantity}× {item.name}: {item.service_status_label}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function lineKey(itemId, optionIds, note, takeaway) {
  return `${itemId}|${[...optionIds].sort().join(',')}|${note}|${takeaway ? 't' : 'd'}`;
}

/**
 * Step 3: the menu, the cart, the review and sending it. Mounted per seat
 * (keyed by table and seat), so choosing another seat always starts an empty
 * order: one guest's items can never be sent to another guest.
 */
function OrderBuilder({ tableId, tableLabel, seat, disabled, onSent, onSeatChanged }) {
  const [cart, setCart] = useState([]);
  const menu = useLoad(() => kitchenApi.waiterMenu(tableId), [tableId], { intervalMs: 60000 });
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [choosing, setChoosing] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [note, setNote] = useState('');
  const [guestName, setGuestName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Kept for retries of this exact order; a change to the order makes a new one.
  const submission = useRef(null);
  useEffect(() => { submission.current = null; }, [cart, note, guestName, seat.customer_session_id]);

  const groups = menu.data?.menu || [];
  const departments = menu.data?.departments || [];
  const itemById = useMemo(() => new Map(groups.flatMap((g) => g.items).map((i) => [String(i.id), i])), [groups]);
  const shown = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => (!department || i.department_id === department) && (!search || i.name.toLowerCase().includes(search.toLowerCase()))),
    }))
    .filter((g) => g.items.length);

  const unitOf = (line) => {
    const item = itemById.get(String(line.menu_item_id));
    if (!item) return line.unit;
    return item.price_rwf + (item.options || []).filter((o) => line.option_ids.includes(o.id)).reduce((s, o) => s + (o.additional_price_rwf || 0), 0);
  };
  const subtotal = cart.reduce((sum, line) => sum + unitOf(line) * line.quantity, 0);
  const count = cart.reduce((n, l) => n + l.quantity, 0);

  const add = (item, optionIds = [], lineNote = '', quantity = 1, takeaway = false) => {
    setError('');
    const key = lineKey(item.id, optionIds, lineNote, takeaway);
    setCart((lines) => {
      const found = lines.find((l) => l.key === key);
      if (found) return lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, l.quantity + quantity) } : l));
      const options = (item.options || []).filter((o) => optionIds.includes(o.id));
      return [...lines, { key, menu_item_id: item.id, name: item.name, option_ids: optionIds, options: options.map((o) => o.name), note: lineNote, takeaway, quantity, unit: item.price_rwf }];
    });
  };
  const setQty = (key, quantity) => setCart((lines) => (quantity <= 0 ? lines.filter((l) => l.key !== key) : lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, quantity) } : l))));

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    if (!submission.current) submission.current = newSubmissionKey();
    try {
      const result = await kitchenApi.waiterOrder(tableId, seat.seat_number, {
        idempotency_key: submission.current,
        customer_session_id: seat.customer_session_id,
        guest_name: !seat.customer_session_id && guestName.trim() ? guestName.trim() : undefined,
        note: note.trim() || undefined,
        expected_subtotal_rwf: subtotal,
        items: cart.map((l) => ({ menu_item_id: l.menu_item_id, quantity: l.quantity, option_ids: l.option_ids, note: l.note || undefined, takeaway: l.takeaway || undefined })),
      });
      submission.current = null;
      setReviewing(false);
      setCart([]);
      setNote('');
      setGuestName('');
      onSent(result);
    } catch (err) {
      if (!err.status) {
        // The order may or may not have reached the kitchen: sending again with the same key is safe.
        setError('The connection dropped. Tap "Send to the kitchen" again: it will not be sent twice.');
      } else {
        setError(err.message || 'Could not send the order.');
        if (err.code === 'PRICES_CHANGED') menu.reload();
        if (err.code === 'SEAT_CHANGED') { onSeatChanged(); setReviewing(false); }
        if (['PRICES_CHANGED', 'SEAT_CHANGED', 'CART_ITEM_UNAVAILABLE', 'OPTION_UNAVAILABLE'].includes(err.code)) submission.current = null;
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card className="!p-4 space-y-3">
        <StepTitle n={3} title={`Order for ${tableLabel}, seat ${seat.seat_number}`} />
        <ErrorNote message={menu.error} />
        {menu.loading && !menu.data ? (
          <Loading />
        ) : (
          <div className="grid lg:grid-cols-[1fr_340px] gap-4 items-start">
            <div className="space-y-3 min-w-0">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input className={`${inputClass} pl-9`} placeholder="Find a dish or drink…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {departments.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {[{ id: '', name: 'Everything' }, ...departments].map((d) => (
                    <button key={d.id || 'all'} type="button" onClick={() => setDepartment(d.id)} className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${department === d.id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-600 border-stone-200'}`}>
                      {d.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="max-h-[60vh] overflow-y-auto rounded-2xl border border-stone-200 divide-y divide-stone-100">
                {shown.length === 0 && <p className="p-4 text-sm text-stone-500">Nothing matches.</p>}
                {shown.map((g) => (
                  <div key={g.category || g.name || g.items[0]?.id}>
                    <p className="px-3 pt-3 pb-1 text-[11px] font-black uppercase tracking-wide text-stone-400">{g.category || g.name}</p>
                    {g.items.map((item) => {
                      const off = item.is_available === false;
                      const inCart = cart.filter((l) => String(l.menu_item_id) === String(item.id)).reduce((n, l) => n + l.quantity, 0);
                      return (
                        <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-gray-900 truncate">{item.name}</p>
                            <p className="text-[11px] text-stone-500">
                              {money(item.price_rwf)}
                              {(item.options || []).length > 0 ? ' · options' : ''}
                              {off ? ' · unavailable' : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {inCart > 0 && <Badge tone="brown">{inCart} in order</Badge>}
                            <button
                              type="button"
                              disabled={off || disabled}
                              onClick={() => setChoosing(item)}
                              aria-label={`Add ${item.name}`}
                              className="w-9 h-9 rounded-full bg-[#2b1206] text-white flex items-center justify-center disabled:opacity-30 active:scale-95"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <CartPanel
              cart={cart}
              unitOf={unitOf}
              subtotal={subtotal}
              count={count}
              setQty={setQty}
              onRemove={(key) => setQty(key, 0)}
              onReview={() => { setError(''); setReviewing(true); }}
              disabled={disabled}
              error={reviewing ? '' : error}
            />
          </div>
        )}
      </Card>

      {/* Phones: the order total stays in reach while scrolling the menu. */}
      {count > 0 && !reviewing && (
        <div className="lg:hidden fixed bottom-4 inset-x-4 z-40">
          <button type="button" onClick={() => { setError(''); setReviewing(true); }} disabled={disabled} className="w-full flex items-center justify-between rounded-2xl bg-[#2b1206] text-white px-5 py-4 shadow-xl disabled:opacity-60">
            <span className="font-bold">Review {count} item{count === 1 ? '' : 's'}</span>
            <span className="font-black">{money(subtotal)}</span>
          </button>
        </div>
      )}

      {choosing && (
        <ChooseItem
          item={choosing}
          onClose={() => setChoosing(null)}
          onAdd={(optionIds, lineNote, quantity, takeaway) => { add(choosing, optionIds, lineNote, quantity, takeaway); setChoosing(null); }}
        />
      )}

      {reviewing && (
        <Modal title={`Check with the guest · ${tableLabel}, seat ${seat.seat_number}`} onClose={() => !busy && setReviewing(false)}>
          <div className="space-y-4">
            <ErrorNote message={error} />
            <div className="rounded-2xl border border-stone-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[#faf6f2] text-[11px] uppercase text-stone-500">
                  <tr><th className="text-left px-3 py-2">Item</th><th className="text-right px-3 py-2">Qty</th><th className="text-right px-3 py-2">Price</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {cart.map((l) => (
                    <tr key={l.key}>
                      <td className="px-3 py-2">
                        <span className="font-bold text-gray-900">{l.name}</span>
                        {(l.options.length > 0 || l.note || l.takeaway) && (
                          <span className="block text-[11px] text-stone-500">{[...l.options, l.takeaway ? 'to take away' : '', l.note ? `“${l.note}”` : ''].filter(Boolean).join(' · ')}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">{l.quantity}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{money(unitOf(l) * l.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#fdfaf6]"><td className="px-3 py-2 font-black" colSpan={2}>Subtotal</td><td className="px-3 py-2 text-right font-black">{money(subtotal)}</td></tr>
                </tfoot>
              </table>
            </div>
            <p className="text-[11px] text-stone-500">The kitchen prices the order and adds it to this seat's own bill; discounts apply on the bill.</p>
            {!seat.customer_session_id && (
              <input className={inputClass} placeholder="Guest's name (optional)" maxLength={40} value={guestName} onChange={(e) => setGuestName(e.target.value)} />
            )}
            <textarea className={inputClass} rows={2} maxLength={300} placeholder="Note for the whole order (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setReviewing(false)}>Change order</Button>
              <Button className="flex-[2]" busy={busy} disabled={!cart.length || disabled} onClick={send}>Send to the kitchen</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function CartPanel({ cart, unitOf, subtotal, count, setQty, onRemove, onReview, disabled, error }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-[#fdfaf6] p-3 space-y-3 lg:sticky lg:top-4">
      <p className="font-black text-gray-900 flex items-center gap-1.5"><NotebookPen className="w-4 h-4" /> This guest's order</p>
      {!cart.length ? (
        <p className="text-sm text-stone-500">Tap + on a dish to add it.</p>
      ) : (
        <div className="space-y-2">
          {cart.map((l) => (
            <div key={l.key} className="rounded-xl bg-white border border-stone-200/80 px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-900 truncate">{l.name}</p>
                  {(l.options.length > 0 || l.note || l.takeaway) && (
                    <p className="text-[11px] text-stone-500">{[...l.options, l.takeaway ? 'to take away' : '', l.note ? `“${l.note}”` : ''].filter(Boolean).join(' · ')}</p>
                  )}
                </div>
                <button type="button" onClick={() => onRemove(l.key)} aria-label={`Remove ${l.name}`} className="text-stone-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setQty(l.key, l.quantity - 1)} aria-label="Fewer" className="w-7 h-7 rounded-full border border-stone-200 flex items-center justify-center"><Minus className="w-3 h-3" /></button>
                  <span className="w-6 text-center text-sm font-black">{l.quantity}</span>
                  <button type="button" onClick={() => setQty(l.key, l.quantity + 1)} disabled={l.quantity >= 50} aria-label="More" className="w-7 h-7 rounded-full bg-[#2b1206] text-white flex items-center justify-center disabled:opacity-30"><Plus className="w-3 h-3" /></button>
                </div>
                <span className="text-sm font-bold">{money(unitOf(l) * l.quantity)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <ErrorNote message={error} />
      <div className="flex items-center justify-between border-t border-stone-200 pt-2">
        <span className="text-sm text-stone-600">{count} item{count === 1 ? '' : 's'}</span>
        <span className="font-black text-gray-900">{money(subtotal)}</span>
      </div>
      <Button className="w-full" disabled={!cart.length || disabled} onClick={onReview}>Review order</Button>
    </div>
  );
}

/** Quantity, options (add-ons, sizes), a note for the kitchen, and here or to take away. */
function ChooseItem({ item, onClose, onAdd }) {
  const [ids, setIds] = useState([]);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [takeaway, setTakeaway] = useState(false);
  const groups = (item.options || []).reduce((map, o) => map.set(o.group_name || 'Options', [...(map.get(o.group_name || 'Options') || []), o]), new Map());
  const unit = item.price_rwf + (item.options || []).filter((o) => ids.includes(o.id)).reduce((s, o) => s + (o.additional_price_rwf || 0), 0);
  return (
    <Modal title={item.name} onClose={onClose}>
      <div className="space-y-4">
        {[...groups.entries()].map(([name, options]) => (
          <div key={name}>
            <p className="text-xs font-black uppercase text-stone-500 mb-1">{name}</p>
            {options.map((o) => (
              <label key={o.id} className="flex items-center justify-between py-1.5 text-sm">
                <span className="flex items-center gap-2">
                  <input type="checkbox" className="w-4 h-4 accent-[#2b1206]" checked={ids.includes(o.id)} onChange={() => setIds((l) => (l.includes(o.id) ? l.filter((x) => x !== o.id) : [...l, o.id]))} />
                  {o.name}
                </span>
                {o.additional_price_rwf > 0 && <span className="text-stone-500">+{money(o.additional_price_rwf)}</span>}
              </label>
            ))}
          </div>
        ))}
        <input className={inputClass} placeholder="Instructions for the kitchen (e.g. no onions)" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="w-4 h-4 accent-[#2b1206]" checked={takeaway} onChange={(e) => setTakeaway(e.target.checked)} />
          To take away
        </label>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Fewer" className="w-9 h-9 rounded-full border border-stone-200 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
            <span className="w-8 text-center font-black">{quantity}</span>
            <button type="button" onClick={() => setQuantity((q) => Math.min(50, q + 1))} aria-label="More" className="w-9 h-9 rounded-full bg-[#2b1206] text-white flex items-center justify-center"><Plus className="w-4 h-4" /></button>
          </div>
          <Button onClick={() => onAdd(ids, note.trim(), quantity, takeaway)}>Add · {money(unit * quantity)}</Button>
        </div>
      </div>
    </Modal>
  );
}
