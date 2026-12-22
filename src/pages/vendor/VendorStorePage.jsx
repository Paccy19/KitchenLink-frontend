import React, { useState } from 'react';
import { ShoppingBag, Plus, Pencil, Trash2, Package, Search, Boxes, Tag, ImagePlus, Minus, History, PackageX, Repeat, Scale, ClipboardCheck, Undo2, ScanLine, Printer, X } from 'lucide-react';
import { kitchenModulesApi } from '../../api/moduleApi';
import { kitchenApi } from '../../api/kitchenApi';
import { vendorDownload } from '../../api/vendorApi';
import { useVendor } from '../../context/VendorContext';
import MarketFields from '../../components/vendor-dashboard/store/MarketFields';
import { PageHeader, Card, Button, Badge, ErrorNote, Empty, Loading, Modal, Field, Stat, inputClass, useLoad, useAction, when, money } from '../../components/vendor-dashboard/ops/ui';

// [key, label, who sees it]
const TABS = [
  ['products', 'Products', () => true],
  ['categories', 'Categories', () => true],
  ['orders', 'Orders', () => true],
  ['till', 'Till', (can) => ['invoices.process_payment', 'invoices.cash', 'invoices.digital'].some(can)],
  ['stocktakes', 'Stocktakes', (can) => can('stock.count') || can('stock.approve_counts')],
  ['returns', 'Returns', (can) => can('returns.view')],
];

/**
 * Product store (module): the kitchen's physical products, their stock, and
 * the store part of orders (confirm, pack, ready). Customers buy them in the
 * same cart and checkout as the menu; payment and bills are the order's.
 * Opens on Products for whoever manages the catalogue, on Orders for packers.
 */
export default function VendorStorePage() {
  const { can, vendor } = useVendor();
  const grocery = vendor?.service === 'grocery';
  const [picked, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab'));
  const tab = picked || (can('products.view') ? 'products' : 'orders');
  return (
    <div className="space-y-5">
      <PageHeader
        title={grocery ? 'Shop' : 'Store'}
        subtitle={grocery ? 'Your products, their stock and your orders. Sell by the piece, the kg or the litre.' : 'Things you sell next to your food. Customers buy them with the food, on one bill.'}
      />
      <div className="flex flex-wrap gap-2">
        {TABS.filter(([, , shown]) => shown(can)).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`px-4 py-2 rounded-full text-sm font-bold border ${tab === key ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-600 border-stone-200'}`}>{label}</button>
        ))}
      </div>
      {tab === 'orders' && <OrdersTab />}
      {tab === 'products' && <ProductsTab />}
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'till' && <TillTab />}
      {tab === 'stocktakes' && <StocktakesTab />}
      {tab === 'returns' && <ReturnsTab />}
    </div>
  );
}

/* ------------------------------------------------------------ orders */

const STEP_TONE = { pending: 'amber', accepted: 'blue', preparing: 'blue', ready: 'emerald', cancelled: 'red' };

/**
 * Orders with store products: the kitchen's normal orders (one checkout, one
 * payment, one bill). Here the store part is confirmed, packed and made
 * ready; the order then goes out like any other (pickup code or delivery).
 */
function OrdersTab() {
  const { can } = useVendor();
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.storeOrders({ status, search, limit: 100 }), [status, search]);
  const action = useAction();
  const counts = data?.counts || {};
  const [missing, setMissing] = useState(null); // { order, line }
  const [weighing, setWeighing] = useState(null); // { order, line }
  const [returning, setReturning] = useState(null); // a finished order
  const advance = (order, next) => action.run(`${order.id}:${next}`, async () => {
    await kitchenModulesApi.advanceStoreOrder(order.id, { status: next });
    reload();
  });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="New" value={counts.pending || 0} tone={counts.pending ? 'warn' : undefined} />
        <Stat label="Confirmed / packing" value={(counts.accepted || 0) + (counts.preparing || 0)} />
        <Stat label="Ready" value={counts.ready || 0} />
        <Stat label="Cancelled" value={counts.cancelled || 0} />
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <select className={`${inputClass} sm:w-48`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">To confirm or pack</option>
          <option value="ready">Ready</option>
          <option value="">All</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
          <input className={`${inputClass} pl-9`} placeholder="Order number or product" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <ErrorNote message={error || action.error} />
      {loading && !data ? <Loading /> : !(data?.orders || []).length ? <Card><Empty icon={ShoppingBag} title="No orders with products here">Products are ordered with the menu, in the same cart and checkout.</Empty></Card> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.orders.map((o) => {
            const t = o.store_ticket;
            return (
              <Card key={o.id} className="!p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-black">{o.order_number} <span className="text-stone-400 font-bold">· {t.code}</span></p>
                    <p className="text-[11px] text-stone-500">{when(o.created_at)} · {o.fulfillment_label}{o.customer_name ? ` · ${o.customer_name}` : ''}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={STEP_TONE[t.status]}>{t.status_label}</Badge>
                    <Badge tone={o.payment_status === 'paid' ? 'emerald' : 'amber'}>{o.payment_status === 'paid' ? 'Paid' : 'Not paid yet'}</Badge>
                  </div>
                </div>
                <div className="mt-3 rounded-2xl border border-stone-200 divide-y divide-stone-100">
                  {o.lines.map((l) => (
                    <div key={l.id} className={`flex items-center gap-3 p-2.5 text-sm ${l.cancelled ? 'opacity-50' : ''}`}>
                      {l.image_url ? <img src={l.image_url} alt="" className="w-9 h-9 rounded-lg object-cover" /> : <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center"><Package className="w-4 h-4 text-stone-400" /></div>}
                      <span className="flex-1 min-w-0">
                        <span className={l.cancelled ? 'line-through' : ''}><b>{l.quantity_label && l.unit !== 'piece' ? l.quantity_label : `${l.quantity}×`}</b> {l.name}{l.variant_name ? ` · ${l.variant_name}` : ''}</span>
                        {l.sku ? <span className="text-[11px] text-stone-400"> · {l.sku}</span> : null}
                        {l.substituted_for && <span className="block text-[11px] text-blue-700">Replaces {l.substituted_for}</span>}
                        {l.cancelled && <span className="block text-[11px] text-red-600">Not available: taken off the order</span>}
                        {!l.cancelled && !l.substituted_for && l.substitution && !l.proposed_substitute && <span className="block text-[11px] text-stone-500">{SUBSTITUTION_TEXT[l.substitution]}</span>}
                        {!l.cancelled && l.proposed_substitute && <span className="block text-[11px] font-bold text-amber-700">Offered {l.proposed_substitute.name}: waiting for the customer’s answer</span>}
                        {!l.cancelled && l.weighed && <span className="block text-[11px] text-emerald-700">Weighed: {l.actual_label}</span>}
                        {l.returned_quantity > 0 && <span className="block text-[11px] text-purple-700">{l.returned_quantity} brought back</span>}
                      </span>
                      <span className="font-bold">{money(l.subtotal_rwf)}</span>
                      {!l.cancelled && WEIGHED_UNITS.includes(l.unit) && !l.weighed && !l.proposed_substitute && can('picking.confirm_items') && ['pending', 'accepted', 'preparing'].includes(t.status) && (
                        <button type="button" title="Weigh" aria-label={`Weigh ${l.name}`} className="p-1.5 rounded-lg text-stone-500 hover:text-emerald-700 hover:bg-emerald-50" onClick={() => setWeighing({ order: o, line: l })}><Scale className="w-4 h-4" /></button>
                      )}
                      {!l.cancelled && !l.substituted_for && can('picking.report_unavailable') && ['pending', 'accepted', 'preparing'].includes(t.status) && (
                        <button type="button" title="Not available" aria-label={`${l.name} is not available`} className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50" onClick={() => setMissing({ order: o, line: l })}><PackageX className="w-4 h-4" /></button>
                      )}
                    </div>
                  ))}
                </div>
                {o.other_items.length > 0 && <p className="text-[11px] text-stone-500 mt-2">Same order, from the kitchen: {o.other_items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</p>}
                {o.payment_hold && <p className="text-[11px] text-amber-700 mt-2">Waiting for payment before packing (your payment rule).</p>}
                {t.allowed_next_statuses.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {t.allowed_next_statuses.map((n) => <Button key={n.id} variant={n.id === 'ready' ? 'success' : 'secondary'} className="!py-1.5 !text-xs" busy={action.busy === `${o.id}:${n.id}`} onClick={() => advance(o, n.id)}>{n.label}</Button>)}
                  </div>
                )}
                {o.status === 'delivered' && can('returns.create') && (
                  <Button variant="secondary" className="!py-1.5 !text-xs mt-3" onClick={() => setReturning(o)}><Undo2 className="w-4 h-4" /> Record a return</Button>
                )}
                {t.status === 'ready' && <p className="text-[11px] text-stone-500 mt-2">Handed over with the rest of the order: {o.fulfillment === 'pickup' ? "the customer's pickup code at the counter" : 'by delivery'}.</p>}
              </Card>
            );
          })}
        </div>
      )}
      {returning && <ReturnForm order={returning} onClose={() => setReturning(null)} onSaved={() => { setReturning(null); reload(); }} />}
      {weighing && <WeighForm order={weighing.order} line={weighing.line} onClose={() => setWeighing(null)} onSaved={() => { setWeighing(null); reload(); }} />}
      {missing && <UnavailableForm order={missing.order} line={missing.line} onClose={() => setMissing(null)} onSaved={() => { setMissing(null); reload(); }} />}
    </div>
  );
}

const SUBSTITUTION_TEXT = {
  similar: 'If out: replace with something similar',
  ask: 'If out: ask the customer first',
  none: 'If out: do not replace',
};
/** Sold by weight or volume: weighed while picking. */
const WEIGHED_UNITS = ['kg', 'g', 'litre', 'ml'];

/**
 * Weigh a line sold by weight or volume. The customer pays for what was
 * weighed, never more than they agreed to; less is refunded. Once per line.
 */
function WeighForm({ order, line, onClose, onSaved }) {
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState(null);
  const action = useAction();
  if (result) {
    return (
      <Modal title="Weighed" onClose={onSaved}>
        <div className="space-y-3 text-sm">
          <p>{line.name}: <b>{result.actual_label}</b> (ordered {line.quantity_label}).</p>
          {result.refund_rwf > 0 ? <p className="font-bold">{money(result.refund_rwf)} goes back to the customer.</p> : <p className="text-stone-500">The price stays what the customer agreed to.</p>}
          <Button className="w-full" onClick={onSaved}>OK</Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`Weigh ${line.name}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-stone-600">{order.order_number} · ordered <b>{line.quantity_label}</b> · {money(line.subtotal_rwf)}</p>
        <Field label={`What the scale shows (${line.unit})`} hint="Less than ordered: the customer pays less. More: they pay what they agreed to, not more.">
          <input className={inputClass} type="number" step="0.001" min="0" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <ErrorNote message={action.error} />
        <Button className="w-full" disabled={!(Number(amount) > 0)} busy={action.busy === 's'} onClick={() => action.run('s', async () => setResult(await kitchenModulesApi.weighItem(order.id, line.id, Number(amount))))}>
          <Scale className="w-4 h-4" /> Confirm weight
        </Button>
      </div>
    </Modal>
  );
}

/**
 * An item ran out: replace it with a similar product (only when the customer
 * allowed it; the server never charges more than the original) or take it
 * off the order (refunded if paid).
 */
function UnavailableForm({ order, line, onClose, onSaved }) {
  const { can } = useVendor();
  // 'similar': replace now; 'ask': offer it and the customer decides; 'none': only take it off.
  const allowed = ['similar', 'ask'].includes(line.substitution);
  const ask = line.substitution === 'ask';
  const [search, setSearch] = useState('');
  const [pick, setPick] = useState(null); // { product, variant_id }
  const [result, setResult] = useState(null);
  const products = useLoad(() => (allowed ? kitchenModulesApi.products({ search, limit: 30 }) : Promise.resolve({ products: [] })), [search, allowed]);
  const action = useAction();
  const choices = (products.data?.products || []).filter((p) => p.id !== line.product_id && p.status === 'published' && p.in_stock);
  const send = (body) => action.run('s', async () => setResult(await kitchenModulesApi.itemUnavailable(order.id, line.id, body)));
  if (result) {
    return (
      <Modal title="Done" onClose={onSaved}>
        <div className="space-y-3 text-sm">
          <p>{result.cancelled ? 'Nothing was left in the order, so it was cancelled.' : result.proposed ? `${pick.product.name} was offered to the customer. Pack the rest; this order can be marked ready once they answer. If they don’t answer, take the item off.` : pick ? `${line.name} was replaced by ${pick.product.name}.` : `${line.name} was taken off the order.`}</p>
          {result.refund_rwf > 0 && <p className="font-bold">{money(result.refund_rwf)} goes back to the customer.</p>}
          <p className="text-stone-500">The customer has been told.</p>
          <Button className="w-full" onClick={onSaved}>OK</Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`${line.name} is not available`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-stone-600">{order.order_number} · {line.quantity_label || `${line.quantity}×`} · {money(line.subtotal_rwf)}</p>
        {allowed ? (
          <>
            {ask
              ? <p>The customer said: <b>ask me first</b>. Pick a replacement to offer them, or take it off. They get a message and answer yes or no; they never pay more than they ordered.</p>
              : <p>The customer said: <b>replace it with something similar</b>. Pick a replacement, or take it off. They never pay more than they ordered: a cheaper one refunds the difference.</p>}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
              <input className={`${inputClass} pl-9`} placeholder="Find a similar product" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="max-h-64 overflow-y-auto rounded-2xl border border-stone-200 divide-y divide-stone-100">
              {products.loading && !products.data ? <Loading /> : !choices.length ? <p className="p-3 text-stone-400">No other products in stock{search ? ' for this search' : ''}.</p> : choices.map((p) => (
                <div key={p.id} className="p-2.5">
                  <div className="flex items-center gap-3">
                    <span className="flex-1">{p.name} <span className="text-[11px] text-stone-400">{money(p.price_rwf)} / {p.step_label}</span></span>
                    {!p.has_variants && <Button variant={pick?.product.id === p.id ? 'success' : 'secondary'} className="!py-1 !text-xs" onClick={() => setPick({ product: p, variant_id: null })}>{pick?.product.id === p.id ? 'Picked' : 'Pick'}</Button>}
                  </div>
                  {p.has_variants && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {p.variants.filter((v) => v.in_stock !== false).map((v) => <Button key={v.id} variant={pick?.variant_id === v.id ? 'success' : 'secondary'} className="!py-1 !text-xs" onClick={() => setPick({ product: p, variant_id: v.id })}>{v.name}</Button>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p>The customer said: <b>do not replace it</b>. It will be taken off the order{order.payment_status === 'paid' ? ' and refunded' : ''}.</p>
        )}
        <ErrorNote message={action.error || products.error} />
        <div className="flex flex-col sm:flex-row gap-2">
          {allowed && <Button className="flex-1" disabled={!pick || !can('picking.propose_substitution')} busy={action.busy === 's' && Boolean(pick)} onClick={() => send({ substitute_product_id: pick.product.id, ...(pick.variant_id ? { substitute_variant_id: pick.variant_id } : {}) })}><Repeat className="w-4 h-4" /> {ask ? 'Offer to the customer' : 'Replace'}</Button>}
          <Button variant="danger" className="flex-1" busy={action.busy === 's' && !pick} onClick={() => { setPick(null); send({}); }}><PackageX className="w-4 h-4" /> Take it off the order</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ till */

const TILL_METHODS = [
  { id: 'cash', label: 'Cash', permission: 'invoices.cash' },
  { id: 'mobile_money', label: 'Mobile Money', permission: 'invoices.digital' },
  { id: 'card', label: 'Card', permission: 'invoices.digital' },
  { id: 'other', label: 'Other', permission: 'invoices.digital' },
];
const newKey = () => `till-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Selling at the till: scan a barcode or search, adjust quantities, take the
 * payment (one method or two), give change. The server prices the sale (the
 * screen's total is only a preview), takes the stock and records the payments
 * in the cashier's open till.
 */
function TillTab() {
  const { can } = useVendor();
  const methods = TILL_METHODS.filter((m) => can('invoices.process_payment') || can(m.permission));
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]); // [{ key, product_id, variant_id, name, price_rwf, quantity, step_label }]
  const [pay, setPay] = useState([{ method: methods[0]?.id || 'cash', amount: '' }]);
  const [tendered, setTendered] = useState('');
  const [key, setKey] = useState(newKey);
  const [done, setDone] = useState(null);
  const action = useAction();
  const found = useLoad(() => (search.trim().length >= 2 ? kitchenModulesApi.products({ search, status: 'published', limit: 12 }) : Promise.resolve({ products: [] })), [search]);
  const total = cart.reduce((s, l) => s + l.price_rwf * l.quantity, 0);
  // One payment line: it follows the total until the cashier changes it.
  const payLines = pay.length === 1 && pay[0].amount === '' ? [{ ...pay[0], amount: String(total) }] : pay;
  const paid = payLines.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const cashPart = payLines.filter((p) => p.method === 'cash').reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const change = tendered !== '' ? Number(tendered) - cashPart : 0;
  const add = (item) => setCart((list) => {
    const k = `${item.product_id}:${item.variant_id || ''}`;
    const existing = list.find((l) => l.key === k);
    return existing ? list.map((l) => (l.key === k ? { ...l, quantity: l.quantity + 1 } : l)) : [...list, { ...item, key: k, quantity: 1 }];
  });
  const scan = () => action.run('scan', async () => {
    const hit = await kitchenModulesApi.tillLookup(code.trim());
    if (hit.needs_variant) { setSearch(hit.name); setCode(''); return; }
    add({ product_id: hit.product_id, variant_id: hit.variant_id, name: hit.name, price_rwf: hit.price_rwf, step_label: hit.step_label });
    setCode('');
  });
  const sell = () => action.run('sell', async () => {
    const result = await kitchenModulesApi.tillSale({
      idempotency_key: key,
      lines: cart.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id || undefined, quantity: l.quantity })),
      payments: payLines.filter((p) => Number(p.amount) > 0).map((p) => ({ method: p.method, amount_rwf: Number(p.amount) })),
      ...(tendered !== '' ? { cash_tendered_rwf: Number(tendered) } : {}),
    });
    setDone(result);
  });
  const next = () => { setDone(null); setCart([]); setPay([{ method: methods[0]?.id || 'cash', amount: '' }]); setTendered(''); setKey(newKey()); };
  const printReceipt = (invoiceId) => action.run('print', async () => {
    const blob = await vendorDownload(kitchenApi.invoiceDocumentUrl(invoiceId, 'receipt'));
    window.open(URL.createObjectURL(blob), '_blank');
  });
  if (done) {
    return (
      <Card className="!p-6 max-w-lg space-y-3">
        <p className="text-lg font-black">Sold · {money(done.total_rwf)}</p>
        <ul className="text-sm space-y-0.5">{done.lines.map((l, i) => <li key={i} className="flex justify-between"><span>{l.quantity_label} {l.name}</span><span>{money(l.subtotal_rwf)}</span></li>)}</ul>
        <p className="text-sm text-stone-600">{done.payments.map((p) => `${TILL_METHODS.find((m) => m.id === p.method)?.label || p.method} ${money(p.amount_rwf)}`).join(' · ')}</p>
        {done.change_rwf > 0 && <p className="text-2xl font-black text-emerald-700">Change: {money(done.change_rwf)}</p>}
        <ErrorNote message={action.error} />
        <div className="flex gap-2">
          {done.invoice_id && <Button variant="secondary" busy={action.busy === 'print'} onClick={() => printReceipt(done.invoice_id)}><Printer className="w-4 h-4" /> Receipt {done.invoice_number}</Button>}
          <Button className="flex-1" onClick={next}>Next customer</Button>
        </div>
      </Card>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <ScanLine className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
            <input className={`${inputClass} pl-9`} autoFocus placeholder="Scan a barcode (or type it) and press Enter" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && code.trim()) scan(); }} />
          </div>
        </div>
        <input className={inputClass} placeholder="Or search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
        {(found.data?.products || []).length > 0 && (
          <div className="rounded-2xl border border-stone-200 divide-y divide-stone-100 bg-white">
            {found.data.products.map((p) => (
              <div key={p.id} className="p-2.5 flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1 min-w-0">{p.name} <span className="text-[11px] text-stone-400">{money(p.price_rwf)} / {p.step_label}{p.track_stock ? ` · ${p.stock} left` : ''}</span></span>
                {p.has_variants
                  ? p.variants.filter((v) => v.is_active !== false && v.in_stock !== false).map((v) => <Button key={v.id} variant="secondary" className="!py-1 !text-xs" onClick={() => add({ product_id: p.id, variant_id: v.id, name: `${p.name} (${v.name})`, price_rwf: v.price_rwf, step_label: p.step_label })}>{v.name}</Button>)
                  : <Button variant="secondary" className="!py-1 !text-xs" disabled={!p.in_stock} onClick={() => add({ product_id: p.id, variant_id: null, name: p.name, price_rwf: p.price_rwf, step_label: p.step_label })}><Plus className="w-3.5 h-3.5" /> Add</Button>}
              </div>
            ))}
          </div>
        )}
        <ErrorNote message={action.error || found.error} />
      </div>
      <Card className="!p-4 space-y-3 h-fit">
        <p className="font-black">Sale</p>
        {!cart.length ? <p className="text-sm text-stone-400">Scan or add products.</p> : (
          <div className="divide-y divide-stone-100">
            {cart.map((l) => (
              <div key={l.key} className="py-2 flex items-center gap-2 text-sm">
                <span className="flex-1 min-w-0">{l.name}<span className="block text-[11px] text-stone-400">{money(l.price_rwf)} / {l.step_label}</span></span>
                <button type="button" aria-label={`One less ${l.name}`} className="w-7 h-7 rounded-lg bg-stone-100" onClick={() => setCart((list) => list.map((x) => (x.key === l.key ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x)))}><Minus className="w-3.5 h-3.5 mx-auto" /></button>
                <span className="w-6 text-center font-bold">{l.quantity}</span>
                <button type="button" aria-label={`One more ${l.name}`} className="w-7 h-7 rounded-lg bg-stone-100" onClick={() => setCart((list) => list.map((x) => (x.key === l.key ? { ...x, quantity: x.quantity + 1 } : x)))}><Plus className="w-3.5 h-3.5 mx-auto" /></button>
                <span className="w-20 text-right font-bold">{money(l.price_rwf * l.quantity)}</span>
                <button type="button" aria-label={`Remove ${l.name}`} className="text-stone-400 hover:text-red-600" onClick={() => setCart((list) => list.filter((x) => x.key !== l.key))}><X className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        )}
        <p className="flex justify-between text-lg font-black"><span>Total</span><span>{money(total)}</span></p>
        {payLines.map((p, i) => (
          <div key={i} className="flex gap-2">
            <select className={inputClass} aria-label="Paid with" value={p.method} onChange={(e) => setPay(payLines.map((x, j) => (j === i ? { ...x, method: e.target.value } : x)))}>
              {methods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <input className={inputClass} type="number" min="0" aria-label="Amount" value={p.amount} onChange={(e) => setPay(payLines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            {payLines.length > 1 && <button type="button" aria-label="Remove payment" onClick={() => setPay(payLines.filter((_, j) => j !== i))}><X className="w-4 h-4 text-stone-400" /></button>}
          </div>
        ))}
        {payLines.length < 3 && methods.length > 1 && <button type="button" className="text-xs font-bold text-[#6d391d]" onClick={() => setPay([...payLines, { method: methods.find((m) => m.id !== payLines[0].method)?.id || methods[0].id, amount: String(Math.max(0, total - paid)) }])}>+ Split the payment</button>}
        {cashPart > 0 && (
          <Field label="Cash handed over (optional)" hint={tendered !== '' && change >= 0 ? `Change: ${money(change)}` : 'To work out the change.'}>
            <input className={inputClass} type="number" min="0" aria-label="Cash handed over" value={tendered} onChange={(e) => setTendered(e.target.value)} />
          </Field>
        )}
        {cart.length > 0 && paid !== total && <p className="text-xs font-bold text-amber-700">The payments must add up to {money(total)}.</p>}
        <Button className="w-full" disabled={!cart.length || paid !== total || (tendered !== '' && change < 0)} busy={action.busy === 'sell'} onClick={sell}>
          Complete sale · {money(total)}
        </Button>
        <p className="text-[11px] text-stone-500">Your till must be open (Bills & till → Cashier till). Every payment is counted when you close it.</p>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------ returns */

/** Record products a customer brought back from a finished order (approved by someone else). */
function ReturnForm({ order, onClose, onSaved }) {
  const { data, error, loading } = useLoad(() => kitchenModulesApi.returnable(order.id), [order.id]);
  const [rows, setRows] = useState({}); // { [itemId]: { quantity, condition, refund_rwf } }
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(null);
  const action = useAction();
  const setRow = (itemId, key, value) => setRows((r) => ({ ...r, [itemId]: { condition: 'resellable', ...r[itemId], [key]: value } }));
  const lines = (data?.lines || []).filter((l) => l.returnable > 0);
  const chosen = Object.entries(rows)
    .filter(([, r]) => Number(r.quantity) > 0)
    .map(([itemId, r]) => ({ item_id: itemId, quantity: Number(r.quantity), condition: r.condition || 'resellable', ...(r.refund_rwf !== undefined && r.refund_rwf !== '' ? { refund_rwf: Number(r.refund_rwf) } : {}) }));
  const total = chosen.reduce((sum, c) => {
    const line = lines.find((l) => l.item_id === c.item_id);
    return sum + (c.refund_rwf ?? (line ? line.price_per_step_rwf * c.quantity : 0));
  }, 0);
  if (done) {
    return (
      <Modal title={`Return ${done.number} recorded`} onClose={onSaved}>
        <div className="space-y-3 text-sm">
          <p>{money(done.refund_rwf)} to give back. Someone allowed to approve returns approves it; then the stock and the money move.</p>
          <Button className="w-full" onClick={onSaved}>OK</Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`Return from ${order.order_number}`} onClose={onClose} wide>
      <div className="space-y-3 text-sm">
        <ErrorNote message={error || action.error} />
        {loading && !data ? <Loading /> : !data?.eligible ? <p>{data?.why_not}</p> : !lines.length ? <p>Everything from this order was already brought back.</p> : (
          <>
            <p className="text-stone-600">{data.refund_via === 'app' ? 'Paid in the app: the money goes back to the customer through KitchenLink, out of your balance (the commission on it comes back to you).' : 'Paid in person: give the money back at the till.'}</p>
            <div className="rounded-2xl border border-stone-200 divide-y divide-stone-100">
              {lines.map((l) => (
                <div key={l.item_id} className="p-3 grid sm:grid-cols-[2fr_1fr_1.3fr_1fr] gap-2 items-end">
                  <div><p className="font-bold">{l.name}</p><p className="text-[11px] text-stone-500">Bought {l.quantity_label} · {money(l.price_per_step_rwf)} each · up to {l.returnable} can come back</p></div>
                  <Field label="How many"><input className={inputClass} type="number" min="0" max={l.returnable} value={rows[l.item_id]?.quantity || ''} onChange={(e) => setRow(l.item_id, 'quantity', e.target.value)} /></Field>
                  <Field label="Condition">
                    <select className={inputClass} value={rows[l.item_id]?.condition || 'resellable'} onChange={(e) => setRow(l.item_id, 'condition', e.target.value)}>
                      <option value="resellable">Can be sold again</option><option value="damaged">Damaged, throw away</option>
                    </select>
                  </Field>
                  <Field label="Refund (RWF)" hint="Empty: the full price"><input className={inputClass} type="number" min="0" value={rows[l.item_id]?.refund_rwf ?? ''} onChange={(e) => setRow(l.item_id, 'refund_rwf', e.target.value)} /></Field>
                </div>
              ))}
            </div>
            <Field label="Why it came back"><input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Sour milk, unopened tray" /></Field>
            <Button className="w-full" disabled={!chosen.length || !reason.trim()} busy={action.busy === 's'} onClick={() => action.run('s', async () => setDone(await kitchenModulesApi.createReturn({ order_id: order.id, reason, lines: chosen })))}>
              <Undo2 className="w-4 h-4" /> Record return · {money(total)}
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}

const RETURN_TONE = { pending: 'amber', approved: 'emerald', rejected: 'red' };

function ReturnsTab() {
  const [status, setStatus] = useState('pending');
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.returns(status || undefined), [status]);
  const action = useAction();
  const rows = data?.returns || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <select className={`${inputClass} sm:w-52`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Waiting for approval</option><option value="approved">Approved</option><option value="rejected">Refused</option><option value="">All</option>
        </select>
        <p className="text-xs text-stone-500">To record a return, open the finished order in Orders and choose “Record a return”.</p>
      </div>
      <ErrorNote message={error || action.error} />
      {loading && !data ? <Loading /> : !rows.length ? <Card><Empty icon={Undo2} title="No returns here" /></Card> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <Card key={r.id} className="!p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-black">{r.number} · {r.order_number}</p>
                  <p className="text-[11px] text-stone-500">{when(r.created_at)} · recorded by {r.created_by || '—'}</p>
                </div>
                <Badge tone={RETURN_TONE[r.status]}>{r.status === 'pending' ? 'Waiting' : r.status === 'approved' ? 'Approved' : 'Refused'}</Badge>
              </div>
              <ul className="text-sm mt-2 space-y-0.5">
                {r.lines.map((l) => <li key={l.id} className="flex justify-between gap-2"><span>{l.quantity_label} {l.name} <span className="text-[11px] text-stone-500">· {l.condition === 'resellable' ? 'back on the shelf' : 'thrown away'}</span></span><span className="font-bold">{money(l.refund_rwf)}</span></li>)}
              </ul>
              <p className="text-xs text-stone-600 mt-2">“{r.reason}”</p>
              <p className="text-sm font-black mt-1">{money(r.refund_rwf)} {r.refund_via === 'app' ? 'back through KitchenLink' : 'back at the till'}</p>
              {r.status === 'rejected' && <p className="text-xs text-red-700 mt-1">Refused: {r.rejection_reason}</p>}
              {r.status === 'pending' && !r.can_decide && <p className="text-xs text-stone-500 mt-2">Someone allowed to approve returns (not the person who recorded it) decides.</p>}
              {r.can_decide && (
                <div className="flex gap-2 mt-3">
                  <Button variant="success" className="flex-1 !py-1.5 !text-xs" busy={action.busy === `a${r.id}`} onClick={() => window.confirm(`Approve ${r.number}? ${money(r.refund_rwf)} goes back to the customer.`) && action.run(`a${r.id}`, async () => { await kitchenModulesApi.approveReturn(r.id); reload(); })}>Approve</Button>
                  <Button variant="danger" className="!py-1.5 !text-xs" busy={action.busy === `r${r.id}`} onClick={() => { const why = window.prompt('Why is the return refused?'); if (why) action.run(`r${r.id}`, async () => { await kitchenModulesApi.rejectReturn(r.id, why); reload(); }); }}>Refuse</Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ stocktakes */

const STOCKTAKE_LABEL = { counting: 'Counting', submitted: 'Waiting for approval', approved: 'Approved', cancelled: 'Cancelled' };
const STOCKTAKE_TONE = { counting: 'blue', submitted: 'amber', approved: 'emerald', cancelled: 'stone' };

function StocktakesTab() {
  const { can } = useVendor();
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.stocktakes(), []);
  const categories = useLoad(() => kitchenModulesApi.storeCategories(), []);
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(null);
  const action = useAction();
  const rows = data?.stocktakes || [];
  const busy = rows.some((r) => ['counting', 'submitted'].includes(r.status));
  if (open) return <StocktakeSheet id={open} onBack={() => { setOpen(null); reload(); }} />;
  return (
    <div className="space-y-4">
      {can('stock.count') && !busy && (
        <Card className="!p-4 flex flex-col sm:flex-row gap-2 sm:items-end">
          <Field label="Count">
            <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Every product</option>
              {(categories.data?.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Button busy={action.busy === 'start'} onClick={() => action.run('start', async () => { const st = await kitchenModulesApi.startStocktake(category ? { category_id: category } : {}); setOpen(st.id); })}>
            <ClipboardCheck className="w-4 h-4" /> Start a stocktake
          </Button>
          <p className="text-xs text-stone-500 sm:ml-2">Count everything in the shop, including orders packed but not collected yet. Stock changes only when someone approves the count.</p>
        </Card>
      )}
      <ErrorNote message={error || action.error} />
      {loading && !data ? <Loading /> : !rows.length ? <Card><Empty icon={ClipboardCheck} title="No stocktakes yet" /></Card> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((st) => (
            <Card key={st.id} className="!p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-black">{st.number}</p>
                  <p className="text-[11px] text-stone-500">{when(st.created_at)} · {st.created_by}</p>
                </div>
                <Badge tone={STOCKTAKE_TONE[st.status]}>{STOCKTAKE_LABEL[st.status]}</Badge>
              </div>
              <p className="text-sm mt-2">{st.summary.counted} of {st.summary.lines} counted · {st.summary.with_difference} differ{st.summary.difference_value_rwf != null ? ` · ${money(st.summary.difference_value_rwf)} at cost` : ''}</p>
              <Button variant="secondary" className="!py-1.5 !text-xs mt-3" onClick={() => setOpen(st.id)}>Open</Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function StocktakeSheet({ id, onBack }) {
  const { data: st, error, loading, reload } = useLoad(() => kitchenModulesApi.stocktake(id), [id]);
  const [counts, setCounts] = useState({});
  const [filter, setFilter] = useState('');
  const action = useAction();
  if (loading && !st) return <Loading />;
  if (!st) return <ErrorNote message={error} />;
  const dirty = Object.keys(counts).length > 0;
  const save = async () => {
    if (!dirty) return;
    await kitchenModulesApi.saveStocktakeCounts(st.id, Object.entries(counts).map(([line_id, v]) => ({ line_id, counted: v === '' ? null : Number(v) })));
    setCounts({});
  };
  const lines = st.lines.filter((l) => !filter || l.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" className="!py-1.5 !text-xs" onClick={onBack}>← All stocktakes</Button>
        <p className="font-black text-lg">{st.number}</p>
        <Badge tone={STOCKTAKE_TONE[st.status]}>{STOCKTAKE_LABEL[st.status]}</Badge>
      </div>
      {st.returned_note && st.status === 'counting' && <p className="text-sm font-bold text-amber-800 bg-amber-50 rounded-xl p-3">Sent back: {st.returned_note}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Lines" value={st.summary.lines} />
        <Stat label="Counted" value={st.summary.counted} />
        <Stat label="Differ" value={st.summary.with_difference} tone={st.summary.with_difference ? 'warn' : undefined} />
        {st.summary.difference_value_rwf != null && <Stat label="Difference at cost" value={money(st.summary.difference_value_rwf)} />}
      </div>
      <input className={inputClass} placeholder="Find a product" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <ErrorNote message={error || action.error} />
      <div className="rounded-2xl border border-stone-200 divide-y divide-stone-100 bg-white">
        {lines.map((l) => {
          const value = counts[l.id] ?? (l.counted ?? '');
          const diff = value === '' ? null : Number(value) - l.expected;
          return (
            <div key={l.id} className="p-3 flex items-center gap-3 text-sm">
              <span className="flex-1 min-w-0"><span className="font-bold">{l.name}</span><span className="block text-[11px] text-stone-500">System: {l.expected_label}{l.counted_by ? ` · counted by ${l.counted_by}` : ''}</span></span>
              {diff !== null && <span className={`text-xs font-bold ${diff === 0 ? 'text-emerald-700' : 'text-red-700'}`}>{diff > 0 ? '+' : ''}{diff}</span>}
              {st.can_count ? (
                <div className="w-24 shrink-0"><input className={inputClass} type="number" min="0" aria-label={`Counted ${l.name}`} value={value} onChange={(e) => setCounts({ ...counts, [l.id]: e.target.value })} /></div>
              ) : (
                <span className="w-24 shrink-0 text-right font-bold">{l.counted_label ?? '—'}</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        {st.can_count && <Button variant="secondary" disabled={!dirty} busy={action.busy === 'save'} onClick={() => action.run('save', async () => { await save(); reload(); })}>Save counts</Button>}
        {st.can_count && <Button busy={action.busy === 'submit'} onClick={() => action.run('submit', async () => { await save(); await kitchenModulesApi.submitStocktake(st.id); reload(); })}>Submit for approval</Button>}
        {st.can_approve && <Button variant="success" busy={action.busy === 'approve'} onClick={() => window.confirm('Approve? Each difference is applied to the stock now.') && action.run('approve', async () => { await kitchenModulesApi.approveStocktake(st.id); reload(); })}>Approve</Button>}
        {st.can_approve && <Button variant="secondary" onClick={() => { const note = window.prompt('What should be counted again?'); if (note) action.run('back', async () => { await kitchenModulesApi.sendBackStocktake(st.id, note); reload(); }); }}>Send back</Button>}
        {st.status === 'submitted' && !st.can_approve && <p className="text-xs text-stone-500 self-center">Someone allowed to approve stocktakes (not the person who submitted it) approves it.</p>}
        {st.can_cancel && <Button variant="danger" onClick={() => window.confirm(`Cancel ${st.number}? Nothing changes in the stock.`) && action.run('cancel', async () => { await kitchenModulesApi.cancelStocktake(st.id); reload(); })}>Cancel</Button>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ products */

function ProductsTab() {
  const { can } = useVendor();
  const [search, setSearch] = useState('');
  const [stock, setStock] = useState('');
  const [editing, setEditing] = useState(null);
  const [adjusting, setAdjusting] = useState(null);
  const [history, setHistory] = useState(null);
  // The filter: stock (low / out), batches expiring within 14 days, or products on promotion.
  const filter = stock === 'expiring' ? { expiring: 14 } : stock === 'promotion' ? { promotion: 'on' } : { stock };
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.products({ search, ...filter, limit: 200 }), [search, stock]);
  const categories = useLoad(() => kitchenModulesApi.storeCategories(), []);
  const action = useAction();
  const products = data?.products || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
          <input className={`${inputClass} pl-9`} placeholder="Name, SKU, brand or barcode" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${inputClass} sm:w-44`} value={stock} onChange={(e) => setStock(e.target.value)}>
          <option value="">All products</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="expiring">Expiring in 14 days</option><option value="promotion">On promotion</option>
        </select>
        {can('products.create') && <Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> New product</Button>}
      </div>
      <ErrorNote message={error || action.error} />
      {loading && !data ? <Loading /> : !products.length ? <Card><Empty icon={Package} title="No products yet">Add the first product your store sells.</Empty></Card> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((p) => (
            <Card key={p.id} className="!p-4">
              <div className="flex gap-3">
                {p.image_url ? <img src={p.image_url} alt="" className="w-16 h-16 rounded-2xl object-cover" /> : <div className="w-16 h-16 rounded-2xl bg-stone-100 flex items-center justify-center"><Package className="w-6 h-6 text-stone-400" /></div>}
                <div className="flex-1 min-w-0">
                  <p className="font-black truncate">{p.name}</p>
                  <p className="text-xs text-stone-500">{[p.category_name, p.brand, p.sku].filter(Boolean).join(' · ') || 'Uncategorised'}</p>
                  <p className="text-sm font-bold mt-1">
                    {p.price_range.from === p.price_range.to ? money(p.price_range.from) : `${money(p.price_range.from)} – ${money(p.price_range.to)}`}
                    {p.on_promotion && !p.has_variants && <span className="ml-1.5 text-xs text-stone-400 line-through font-semibold">{money(p.regular_price_rwf)}</span>}
                    {p.unit && p.unit !== 'piece' ? <span className="text-xs text-stone-500 font-semibold"> / {p.step_label}</span> : null}
                  </p>
                  {p.cost_price_rwf != null && <p className="text-[11px] text-stone-500">Costs you {money(p.cost_price_rwf)}{p.price_rwf > 0 ? ` · margin ${Math.round(((p.price_rwf - p.cost_price_rwf) / p.price_rwf) * 100)}%` : ''}</p>}
                  {p.sold_by_measure && p.unit_amount !== 1 && <p className="text-[11px] text-stone-500">{money(p.unit_price_rwf)} per {p.unit}</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                <Badge tone={p.status === 'published' ? 'emerald' : p.status === 'archived' ? 'stone' : 'amber'}>{p.status === 'published' ? 'In the store' : p.status === 'archived' ? 'Archived' : 'Draft'}</Badge>
                {p.track_stock ? <Badge tone={!p.in_stock ? 'red' : p.low_stock ? 'amber' : 'stone'}>{p.unit && p.unit !== 'piece' && p.stock_label ? p.stock_label : p.stock} in stock</Badge> : <Badge>Stock not counted</Badge>}
                {p.track_stock && p.reserved > 0 && <Badge tone="blue">{p.reserved} in open orders</Badge>}
                {p.on_promotion && <Badge tone="red">On promotion{p.promo_ends_at ? ` until ${new Date(p.promo_ends_at).toLocaleDateString()}` : ''}</Badge>}
                {p.next_expiry && <Badge tone={new Date(p.next_expiry) - Date.now() < 7 * 86400000 ? 'red' : 'stone'}>Expires {new Date(p.next_expiry).toLocaleDateString()}</Badge>}
                {p.has_variants && <Badge tone="blue">{p.variants.length} options</Badge>}
                {p.is_featured && <Badge tone="brown">Featured</Badge>}
                <Badge>{p.sold_count} sold</Badge>
              </div>
              {(PRODUCT_EDIT.some(can) || can('products.delete') || (p.track_stock && (can('stock.movements') || STOCK_ACTIONS.some((x) => can(x.permission))))) && (
                <div className="flex gap-2 mt-3">
                  {PRODUCT_EDIT.some(can) && <Button variant="secondary" className="flex-1 !py-1.5 !text-xs" onClick={() => setEditing(p)}><Pencil className="w-3.5 h-3.5" /> Edit</Button>}
                  {p.track_stock && STOCK_ACTIONS.some((x) => can(x.permission)) && <Button variant="soft" className="!py-1.5 !text-xs" onClick={() => setAdjusting(p)}><Boxes className="w-3.5 h-3.5" /> Stock</Button>}
                  {p.track_stock && can('stock.movements') && <Button variant="soft" className="!py-1.5 !px-2.5" aria-label={`Stock history of ${p.name}`} title="Stock history" onClick={() => setHistory(p)}><History className="w-3.5 h-3.5" /></Button>}
                  {can('products.delete') && <Button variant="danger" className="!py-1.5 !px-2.5" aria-label={`Remove ${p.name}`} onClick={() => window.confirm(`Remove ${p.name}? If it was ever ordered it is archived (its orders keep it).`) && action.run(p.id, async () => { await kitchenModulesApi.deleteProduct(p.id); reload(); })}><Trash2 className="w-3.5 h-3.5" /></Button>}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {editing && <ProductForm product={editing} categories={categories.data?.categories || []} onCategoryAdded={categories.reload} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {history && <StockHistory product={history} onClose={() => setHistory(null)} />}
      {adjusting && <StockForm product={adjusting} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); reload(); }} />}
    </div>
  );
}

const UNIT_OPTIONS = [['piece', 'piece'], ['kg', 'kg'], ['g', 'g'], ['litre', 'litre'], ['ml', 'ml'], ['pack', 'pack'], ['tray', 'tray'], ['bunch', 'bunch'], ['dozen', 'dozen']];
const MEASURES = ['kg', 'g', 'litre', 'ml'];
/** "0.5 kg", "1 piece": wording only (prices come from the server). */
const stepText = (unit, amount) => `${Number(amount) || 1} ${unit}`;

/** Every stock change of a product: sales, deliveries, corrections, substitutions. */
function StockHistory({ product, onClose }) {
  const { data, error, loading } = useLoad(() => kitchenModulesApi.productStockHistory(product.id), [product.id]);
  return (
    <Modal title={`Stock history: ${product.name}`} onClose={onClose}>
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : !(data?.movements || []).length ? <Empty icon={History} title="No stock changes yet" /> : (
        <div className="max-h-[60vh] overflow-y-auto divide-y divide-stone-100">
          {data.movements.map((m) => (
            <div key={m.id} className="flex items-start gap-3 py-2.5 text-sm">
              <span className={`w-20 font-black ${m.delta > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{m.delta_label}</span>
              <span className="flex-1">
                <b>{m.reason_label}</b>{m.variant_name ? ` · ${m.variant_name}` : ''}{m.order_number ? ` · ${m.order_number}` : ''}
                {m.note && <span className="block text-[11px] text-stone-500">{m.note}</span>}
                <span className="block text-[11px] text-stone-400">{when(m.at)}{m.by ? ` · ${m.by}` : ''}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

const blankVariant = () => ({ name: '', sku: '', price_rwf: '', stock: 0, is_active: true, barcode: '', cost_price_rwf: '', promo_price_rwf: '' });

const NEW_CATEGORY = '__new__';

/** A date from the server as the value of a datetime-local field (local time), and back. */
const toLocalInput = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

function ProductForm({ product, categories: loaded, onCategoryAdded, onClose, onSaved }) {
  const { can } = useVendor();
  const isNew = !product.id;
  // price_rwf is what it sells for now (the promotional price during a promotion): the form edits the regular price.
  const regular = product.regular_price_rwf ?? product.price_rwf;
  // Fields only some people may change (the server checks each again).
  const may = {
    cost: can('products.view_cost_price') && (can('products.manage_cost_price') || !isNew),
    editCost: can('products.manage_cost_price'),
    barcode: can('products.manage_barcodes'),
    tax: can('products.manage_tax'),
    promo: can('products.manage_promotions'),
  };
  const [form, setForm] = useState({
    barcode: product.barcode || '',
    cost_price_rwf: product.cost_price_rwf ?? '',
    tax_rate_percent: product.tax_rate_percent ?? 0,
    promo_price_rwf: product.promo_price_rwf ?? '',
    promo_starts_at: toLocalInput(product.promo_starts_at),
    promo_ends_at: toLocalInput(product.promo_ends_at),
    name: product.name || '',
    description: product.description || '',
    category_id: product.category_id || '',
    brand: product.brand || '',
    sku: product.sku || '',
    price_rwf: regular ?? '',
    unit: product.unit || 'piece',
    unit_amount: product.unit_amount ?? 1,
    unit_price_rwf: regular != null ? Math.round(regular / (product.unit_amount || 1)) : '',
    track_stock: product.track_stock ?? true,
    stock: 0,
    low_stock_threshold: product.low_stock_threshold ?? 0,
    is_featured: product.is_featured || false,
    // A new product goes straight into the store; Draft and Archived are under More details.
    status: product.status || 'published',
  });
  const [variants, setVariants] = useState((product.variants || []).map((v) => ({ ...v, price_rwf: v.regular_price_rwf ?? v.price_rwf, promo_price_rwf: v.promo_price_rwf ?? '', cost_price_rwf: v.cost_price_rwf ?? '', barcode: v.barcode || '' })));
  // Marketplace catalogue: its global category, specifications and what customers type in.
  const [market, setMarket] = useState({ market_category_id: product.market_category_id || '', specs: product.specs || {}, customizations: product.customizations || [] });
  const [file, setFile] = useState(null);
  const [added, setAdded] = useState([]);
  const [newCategory, setNewCategory] = useState(null); // text while adding one
  const categories = [...loaded, ...added.filter((a) => !loaded.some((c) => c.id === a.id))];
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const pickCategory = (e) => {
    if (e.target.value === NEW_CATEGORY) setNewCategory('');
    else setForm({ ...form, category_id: e.target.value });
  };
  const addCategory = () => action.run('cat', async () => {
    const c = await kitchenModulesApi.createStoreCategory({ name: newCategory });
    setAdded((list) => [...list, c]);
    setForm((f) => ({ ...f, category_id: c.id }));
    setNewCategory(null);
    onCategoryAdded?.();
  });
  const setVariant = (i, key, value) => setVariants((list) => list.map((v, j) => (j === i ? { ...v, [key]: value } : v)));
  const save = () => action.run('s', async () => {
    const byMeasure = MEASURES.includes(form.unit);
    if (!String(form.name).trim()) throw new Error('Give the product a name.');
    const priced = variants.length ? true : Number(byMeasure ? form.unit_price_rwf : form.price_rwf) > 0;
    if (form.status === 'published' && !priced) throw new Error('Add a price, or choose Draft under More details.');
    const { unit_price_rwf: perUnit, barcode, cost_price_rwf: cost, tax_rate_percent: tax, promo_price_rwf: promo, promo_starts_at: starts, promo_ends_at: ends, ...rest } = form;
    const moneyOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
    const body = {
      ...rest,
      ...(may.barcode ? { barcode } : {}),
      ...(may.editCost ? { cost_price_rwf: moneyOrNull(cost) } : {}),
      ...(may.tax ? { tax_rate_percent: Number(tax || 0) } : {}),
      ...(may.promo ? { promo_price_rwf: moneyOrNull(promo), promo_starts_at: fromLocalInput(starts), promo_ends_at: fromLocalInput(ends) } : {}),
      unit_amount: Number(form.unit_amount || 1),
      // By kg / litre the shop gives the price per unit; the server works out the step's price.
      ...(byMeasure && !variants.length ? { unit_price_rwf: Number(perUnit || 0) } : {}),
      price_rwf: Number(form.price_rwf || 0),
      low_stock_threshold: Number(form.low_stock_threshold || 0),
      category_id: form.category_id || null,
      // Only products that use (or used) a marketplace category send these.
      ...(market.market_category_id || product.market_category_id ? { market_category_id: market.market_category_id || null, ...(market.market_category_id ? { specs: market.specs, customizations: market.customizations } : {}) } : {}),
      variants: variants.filter((v) => String(v.name || '').trim()).map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        name: v.name,
        ...(v.attributes && Object.keys(v.attributes).length ? { attributes: v.attributes } : {}),
        ...(v.image_url !== undefined ? { image_url: v.image_url || '' } : {}),
        sku: v.sku,
        price_rwf: Number(v.price_rwf || 0),
        stock: Number(v.stock || 0),
        is_active: v.is_active !== false,
        // Left out when this person may not change them: the server keeps them as they were.
        ...(may.barcode ? { barcode: v.barcode || '' } : {}),
        ...(may.editCost ? { cost_price_rwf: moneyOrNull(v.cost_price_rwf) } : {}),
        ...(may.promo ? { promo_price_rwf: moneyOrNull(v.promo_price_rwf) } : {}),
      })),
    };
    if (isNew) body.stock = Number(form.stock || 0);
    else delete body.stock;
    if (isNew) await kitchenModulesApi.createProduct(body, file);
    else await kitchenModulesApi.updateProduct(product.id, body, file);
    onSaved();
  });
  return (
    <Modal title={isNew ? 'New product' : `Edit ${product.name}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name"><input className={inputClass} value={form.name} onChange={set('name')} placeholder="Espresso machine" /></Field>
          <Field label="Sold by" hint={`Customers buy it in steps of ${stepText(form.unit, form.unit_amount)}.`}>
            <div className="flex gap-2">
              <input className={`${inputClass} w-24`} type="number" min="0" step="any" aria-label="Step" value={form.unit_amount} onChange={set('unit_amount')} />
              <select className={inputClass} aria-label="Unit" value={form.unit} onChange={set('unit')}>
                {UNIT_OPTIONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </div>
          </Field>
          {MEASURES.includes(form.unit) && !variants.length ? (
            <Field label={`Price per ${form.unit} (RWF)`} hint="The price of each step is worked out from this."><input className={inputClass} type="number" min="0" value={form.unit_price_rwf} onChange={set('unit_price_rwf')} /></Field>
          ) : (
            <Field label={form.unit === 'piece' && Number(form.unit_amount) === 1 ? 'Price (RWF)' : `Price per ${stepText(form.unit, form.unit_amount)} (RWF)`} hint={variants.length ? 'Each option below has its own price.' : 'What customers pay.'}><input className={inputClass} type="number" min="0" value={form.price_rwf} onChange={set('price_rwf')} /></Field>
          )}
          {form.track_stock && isNew && !variants.length && <Field label="How many you have now (optional)" hint={form.unit !== 'piece' || Number(form.unit_amount) !== 1 ? `Counted in steps of ${stepText(form.unit, form.unit_amount)}.` : undefined}><input className={inputClass} type="number" min="0" value={form.stock} onChange={set('stock')} /></Field>}
        </div>
        <Field label={product.image_url ? 'Replace the main photo' : 'Main photo (optional)'}>
          <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
        </Field>
        <details className="rounded-2xl border border-stone-200 p-3" open={Boolean(product.market_category_id) || undefined}>
          <summary className="cursor-pointer text-sm font-bold text-stone-700">Marketplace category and specifications (optional)</summary>
          <p className="mt-1 text-xs text-stone-500">Helps customers find it and compare: brand, size, storage, colour and more.</p>
          <div className="mt-3">
            <MarketFields value={market} onChange={setMarket} variants={variants} setVariants={setVariants} blankVariant={blankVariant} />
          </div>
        </details>
        {/* Everything else is optional: kept here so shops that use barcodes, VAT, promotions or options still can. */}
        <details className="rounded-2xl border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-bold text-stone-700">More details (optional)</summary>
          <p className="mt-1 text-xs text-stone-500">Category, description, barcode, cost price, VAT, promotion, options and more.</p>
          <div className="mt-3 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Category (optional)">
                {newCategory === null ? (
                  <select className={inputClass} value={form.category_id} onChange={pickCategory}>
                    <option value="">No category</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    <option value={NEW_CATEGORY}>+ New category…</option>
                  </select>
                ) : (
                  <div className="flex gap-2">
                    <input className={inputClass} autoFocus aria-label="New category name" placeholder="e.g. Coffee beans" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newCategory.trim()) { e.preventDefault(); addCategory(); } }} />
                    <Button className="!py-2" busy={action.busy === 'cat'} disabled={!newCategory.trim()} onClick={addCategory}>Add</Button>
                    <Button variant="secondary" className="!py-2" onClick={() => setNewCategory(null)}>Cancel</Button>
                  </div>
                )}
              </Field>
              <Field label="Brand (optional)"><input className={inputClass} value={form.brand} onChange={set('brand')} /></Field>
              <Field label="SKU (optional)"><input className={inputClass} value={form.sku} onChange={set('sku')} disabled={!isNew && !may.barcode} /></Field>
              {(may.barcode || form.barcode) && <Field label="Barcode (optional)" hint="Scan or type the number on the pack."><input className={inputClass} inputMode="numeric" value={form.barcode} onChange={set('barcode')} disabled={!may.barcode} /></Field>}
              {may.cost && !variants.length && <Field label={`Cost price per ${stepText(form.unit, form.unit_amount)} (RWF, optional)`} hint="What it costs you. Customers never see it."><input className={inputClass} type="number" min="0" value={form.cost_price_rwf} onChange={set('cost_price_rwf')} disabled={!may.editCost} /></Field>}
              {may.tax && (
                <Field label="VAT included in the price">
                  <select className={inputClass} value={String(form.tax_rate_percent)} onChange={set('tax_rate_percent')}>
                    <option value="0">None (exempt)</option><option value="18">18% VAT</option>
                    {![0, 18].includes(Number(form.tax_rate_percent)) && <option value={String(form.tax_rate_percent)}>{form.tax_rate_percent}%</option>}
                  </select>
                </Field>
              )}
              <Field label="Shown in the store">
                <select className={inputClass} value={form.status} onChange={set('status')}>
                  <option value="draft">Draft (hidden)</option><option value="published">In the store</option><option value="archived">Archived</option>
                </select>
              </Field>
              {form.track_stock && <Field label="Warn me at (low stock, optional)"><input className={inputClass} type="number" min="0" value={form.low_stock_threshold} onChange={set('low_stock_threshold')} /></Field>}
            </div>
            <Field label="Description (optional)"><textarea className={inputClass} rows={3} value={form.description} onChange={set('description')} /></Field>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.track_stock} onChange={set('track_stock')} /> Count stock</label>
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.is_featured} onChange={set('is_featured')} /> Featured</label>
            </div>
            {may.promo && (
              <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
                <p className="font-bold text-sm">Promotion (optional)</p>
                <p className="text-xs text-stone-500">A lower price between two dates. Customers see the regular price crossed out. Leave a date empty to start now or never end.</p>
                <div className="grid sm:grid-cols-3 gap-3">
                  {!variants.length && <Field label="Promotional price (RWF)"><input className={inputClass} type="number" min="0" value={form.promo_price_rwf} onChange={set('promo_price_rwf')} /></Field>}
                  <Field label="From"><input className={inputClass} type="datetime-local" value={form.promo_starts_at} onChange={set('promo_starts_at')} /></Field>
                  <Field label="Until"><input className={inputClass} type="datetime-local" value={form.promo_ends_at} onChange={set('promo_ends_at')} /></Field>
                </div>
                {variants.length > 0 && <p className="text-xs text-stone-500">Each option below takes its own promotional price.</p>}
              </div>
            )}
            <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-sm">Options (optional: size, colour, model…)</p>
                <Button variant="soft" className="!py-1 !text-xs" onClick={() => setVariants([...variants, blankVariant()])}><Plus className="w-3.5 h-3.5" /> Add option</Button>
              </div>
              {!variants.length && <p className="text-xs text-stone-400">None: the product has one price and one stock count.</p>}
              {variants.map((v, i) => (
                <div key={v.id || i} className="grid grid-cols-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 items-end">
                  <Field label="Option"><input className={inputClass} value={v.name} onChange={(e) => setVariant(i, 'name', e.target.value)} placeholder="Large / Black" /></Field>
                  <Field label="SKU"><input className={inputClass} value={v.sku} onChange={(e) => setVariant(i, 'sku', e.target.value)} /></Field>
                  <Field label="Price"><input className={inputClass} type="number" min="0" value={v.price_rwf} onChange={(e) => setVariant(i, 'price_rwf', e.target.value)} /></Field>
                  <Field label={v.id ? 'Stock (use Stock)' : 'Stock'}><input className={inputClass} type="number" min="0" value={v.stock} disabled={Boolean(v.id)} onChange={(e) => setVariant(i, 'stock', e.target.value)} /></Field>
                  <Button variant="danger" className="!py-2 !px-2.5" aria-label="Remove option" onClick={() => setVariants(variants.filter((_, j) => j !== i))}><Minus className="w-3.5 h-3.5" /></Button>
                  {!isNew && (product.images || []).length > 0 && (
                    <div className="col-span-2 sm:col-span-5">
                      <Field label="Picture for this option (optional)">
                        <select className={inputClass} value={v.image_url || ''} onChange={(e) => setVariant(i, 'image_url', e.target.value)}>
                          <option value="">The product's main photo</option>
                          {product.images.map((url, n) => <option key={url} value={url}>Photo {n + 1}</option>)}
                        </select>
                      </Field>
                    </div>
                  )}
                  {(may.barcode || may.cost || may.promo) && (
                    <div className="col-span-2 sm:col-span-5 grid grid-cols-3 gap-2 pb-2 border-b border-stone-100">
                      {may.barcode && <Field label="Barcode"><input className={inputClass} inputMode="numeric" value={v.barcode} onChange={(e) => setVariant(i, 'barcode', e.target.value)} /></Field>}
                      {may.cost && <Field label="Cost price"><input className={inputClass} type="number" min="0" value={v.cost_price_rwf} disabled={!may.editCost} onChange={(e) => setVariant(i, 'cost_price_rwf', e.target.value)} /></Field>}
                      {may.promo && <Field label="Promo price"><input className={inputClass} type="number" min="0" value={v.promo_price_rwf} onChange={(e) => setVariant(i, 'promo_price_rwf', e.target.value)} /></Field>}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {!isNew && <ProductImages product={product} />}
          </div>
        </details>
        <ErrorNote message={action.error} />
        <Button className="w-full" busy={action.busy === 's'} onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}

function ProductImages({ product }) {
  const [images, setImages] = useState(product.images || []);
  const action = useAction();
  return (
    <div className="space-y-2">
      <p className="font-bold text-sm">Photos</p>
      <div className="flex flex-wrap gap-2">
        {images.map((url) => (
          <div key={url} className="relative">
            <img src={url} alt="" className="w-16 h-16 rounded-xl object-cover" />
            <button type="button" aria-label="Remove photo" className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-red-200 text-red-600 text-xs" onClick={() => action.run(url, async () => setImages((await kitchenModulesApi.removeProductImage(product.id, url)).images))}>×</button>
          </div>
        ))}
        <label className="w-16 h-16 rounded-xl border border-dashed border-stone-300 flex items-center justify-center cursor-pointer text-stone-400">
          <ImagePlus className="w-5 h-5" />
          <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && action.run('add', async () => setImages((await kitchenModulesApi.addProductImage(product.id, e.target.files[0])).images))} />
        </label>
      </div>
      <ErrorNote message={action.error} />
    </div>
  );
}

/** What someone may change on a product's page, besides its stock (any one shows Edit; the server checks each field). */
const PRODUCT_EDIT = ['products.update', 'products.publish', 'products.manage_selling_price', 'products.manage_availability', 'products.manage_variants', 'stock.thresholds', 'products.manage_cost_price', 'products.manage_barcodes', 'products.manage_tax', 'products.manage_promotions'];

/** The stock changes, each its own button and permission. `sign`: what the amount does (0 = the person types + or -). */
const STOCK_ACTIONS = [
  { reason: 'received', label: 'Add stock', hint: 'A delivery arrived.', sign: 1, permission: 'stock.add' },
  { reason: 'returned', label: 'Customer return', hint: 'Back on the shelf, sellable.', sign: 1, permission: 'stock.add' },
  { reason: 'other', label: 'Remove stock', hint: 'Taken out for another reason (say why).', sign: -1, permission: 'stock.remove' },
  { reason: 'damaged', label: 'Write off', hint: 'Damaged or expired, thrown away.', sign: -1, permission: 'stock.write_off' },
  { reason: 'count', label: 'Correct after a count', hint: 'Type the difference you found: 3 or -3.', sign: 0, permission: 'stock.adjust' },
];

function StockForm({ product, onClose, onSaved }) {
  const { can } = useVendor();
  const actions = STOCK_ACTIONS.filter((x) => can(x.permission));
  const [form, setForm] = useState({ variant_id: product.variants?.[0]?.id || '', amount: '', reason: actions[0]?.reason || 'received', note: '', batch_number: '', expiry_date: '', batch_id: '' });
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const chosen = STOCK_ACTIONS.find((x) => x.reason === form.reason);
  const amount = Number(form.amount);
  const delta = chosen?.sign ? chosen.sign * Math.abs(amount) : amount;
  const steps = product.unit && product.unit !== 'piece';
  // Batches of this product (or of the chosen option) not all thrown away yet.
  const batches = (product.batches || []).filter((b) => b.quantity > b.written_off && (!product.has_variants || b.variant_id === form.variant_id));
  return (
    <Modal title={`Stock: ${product.name}`} onClose={onClose}>
      <div className="space-y-3">
        {product.has_variants && (
          <Field label="Option">
            <select className={inputClass} value={form.variant_id} onChange={set('variant_id')}>
              {product.variants.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.stock} in stock)</option>)}
            </select>
          </Field>
        )}
        {!product.has_variants && <p className="text-sm">{steps && product.stock_label ? product.stock_label : product.stock} in stock now.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="What happened">
          {actions.map((x) => (
            <button
              key={x.reason}
              type="button"
              role="radio"
              aria-checked={form.reason === x.reason}
              onClick={() => setForm({ ...form, reason: x.reason })}
              className={`text-left rounded-xl border p-3 transition ${form.reason === x.reason ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-stone-200 hover:border-stone-300'}`}
            >
              <span className="block text-sm font-bold">{x.label}</span>
              <span className="block text-xs text-stone-500 mt-0.5">{x.hint}</span>
            </button>
          ))}
        </div>
        <Field
          label={chosen?.sign === 0 ? 'Difference' : chosen?.sign < 0 ? 'How much to take out' : 'How much to add'}
          hint={steps ? `Counted in steps of ${product.step_label}: 4 means ${stepText(product.unit, 4 * (product.unit_amount || 1))}.` : undefined}
        >
          <input className={inputClass} type="number" min={chosen?.sign ? 1 : undefined} value={form.amount} onChange={set('amount')} />
        </Field>
        {form.reason === 'received' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Batch number (optional)"><input className={inputClass} value={form.batch_number} onChange={set('batch_number')} /></Field>
            <Field label="Expiry date (optional)"><input className={inputClass} type="date" value={form.expiry_date} onChange={set('expiry_date')} /></Field>
          </div>
        )}
        {form.reason === 'damaged' && batches.length > 0 && (
          <Field label="From which batch (optional)">
            <select className={inputClass} value={form.batch_id} onChange={set('batch_id')}>
              <option value="">Not a particular batch</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.batch_number || 'No number'}{b.expiry_date ? ` · expires ${new Date(b.expiry_date).toLocaleDateString()}` : ''} · {b.quantity - b.written_off} left</option>)}
            </select>
          </Field>
        )}
        <Field label={form.reason === 'other' ? 'Why' : 'Note (optional)'}><input className={inputClass} value={form.note} onChange={set('note')} /></Field>
        <ErrorNote message={action.error} />
        <Button className="w-full" disabled={!chosen || !delta || (form.reason === 'other' && !form.note.trim())} busy={action.busy === 's'} onClick={() => action.run('s', async () => {
          await kitchenModulesApi.adjustProductStock(product.id, {
            reason: form.reason,
            note: form.note,
            delta,
            variant_id: product.has_variants ? form.variant_id : undefined,
            ...(form.reason === 'received' && form.batch_number ? { batch_number: form.batch_number } : {}),
            ...(form.reason === 'received' && form.expiry_date ? { expiry_date: new Date(`${form.expiry_date}T23:59:00`).toISOString() } : {}),
            ...(form.reason === 'damaged' && form.batch_id ? { batch_id: form.batch_id } : {}),
          });
          onSaved();
        })}>{chosen ? `${chosen.label}${delta ? ` (${delta > 0 ? '+' : ''}${delta})` : ''}` : 'Save'}</Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ categories */

function CategoriesTab() {
  const { can } = useVendor();
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.storeCategories(), []);
  const [name, setName] = useState('');
  const action = useAction();
  return (
    <div className="space-y-4">
      {can('categories.create') && (
        <div className="flex gap-2">
          <input className={inputClass} placeholder="New category, e.g. Coffee beans" value={name} onChange={(e) => setName(e.target.value)} />
          <Button busy={action.busy === 'add'} disabled={!name.trim()} onClick={() => action.run('add', async () => { await kitchenModulesApi.createStoreCategory({ name }); setName(''); reload(); })}><Plus className="w-4 h-4" /> Add</Button>
        </div>
      )}
      <ErrorNote message={error || action.error} />
      {loading && !data ? <Loading /> : !(data?.categories || []).length ? <Card><Empty icon={Tag} title="No categories yet" /></Card> : (
        <Card className="!p-0 divide-y divide-stone-100">
          {data.categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between p-4">
              <div><p className="font-bold">{c.name}</p><p className="text-xs text-stone-400">{c.product_count} product{c.product_count === 1 ? '' : 's'}</p></div>
              {(can('categories.update') || can('categories.delete')) && (
                <div className="flex gap-2">
                  <Button variant="secondary" className="!py-1.5 !text-xs" onClick={() => { const n = window.prompt('New name', c.name); if (n) action.run(c.id, async () => { await kitchenModulesApi.updateStoreCategory(c.id, { name: n }); reload(); }); }}><Pencil className="w-3.5 h-3.5" /></Button>
                  <Button variant="danger" className="!py-1.5 !px-2.5" onClick={() => window.confirm(`Remove ${c.name}? Its products stay, without a category.`) && action.run(c.id, async () => { await kitchenModulesApi.deleteStoreCategory(c.id); reload(); })}><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
