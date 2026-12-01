import React, { useState } from 'react';
import { ShoppingBag, Plus, Pencil, Trash2, Package, Search, Boxes, Tag, ImagePlus, Minus } from 'lucide-react';
import { kitchenModulesApi } from '../../api/moduleApi';
import { useVendor } from '../../context/VendorContext';
import { PageHeader, Card, Button, Badge, ErrorNote, Empty, Loading, Modal, Field, Stat, inputClass, useLoad, useAction, when, money } from '../../components/vendor-dashboard/ops/ui';

const TABS = [
  ['products', 'Products'],
  ['categories', 'Categories'],
  ['orders', 'Orders'],
];

/**
 * Product store (module): the kitchen's physical products, their stock, and
 * the store part of orders (confirm, pack, ready). Customers buy them in the
 * same cart and checkout as the menu; payment and bills are the order's.
 * Opens on Products for whoever manages the catalogue, on Orders for packers.
 */
export default function VendorStorePage() {
  const { can } = useVendor();
  const [picked, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab'));
  const tab = picked || (can('store.products') ? 'products' : 'orders');
  return (
    <div className="space-y-5">
      <PageHeader
        title="Store"
        subtitle="Products sold with your menu: same cart, same checkout, same bill. Here: the catalogue, stock, and packing."
      />
      <div className="flex gap-2">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`px-4 py-2 rounded-full text-sm font-bold border ${tab === key ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-600 border-stone-200'}`}>{label}</button>
        ))}
      </div>
      {tab === 'orders' && <OrdersTab />}
      {tab === 'products' && <ProductsTab />}
      {tab === 'categories' && <CategoriesTab />}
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
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.storeOrders({ status, search, limit: 100 }), [status, search]);
  const action = useAction();
  const counts = data?.counts || {};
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
                    <div key={l.id} className="flex items-center gap-3 p-2.5 text-sm">
                      {l.image_url ? <img src={l.image_url} alt="" className="w-9 h-9 rounded-lg object-cover" /> : <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center"><Package className="w-4 h-4 text-stone-400" /></div>}
                      <span className="flex-1"><b>{l.quantity}×</b> {l.name}{l.sku ? <span className="text-[11px] text-stone-400"> · {l.sku}</span> : null}</span>
                      <span className="font-bold">{money(l.subtotal_rwf)}</span>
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
                {t.status === 'ready' && <p className="text-[11px] text-stone-500 mt-2">Handed over with the rest of the order: {o.fulfillment === 'pickup' ? "the customer's pickup code at the counter" : 'by delivery'}.</p>}
              </Card>
            );
          })}
        </div>
      )}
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
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.products({ search, stock, limit: 200 }), [search, stock]);
  const categories = useLoad(() => kitchenModulesApi.storeCategories(), []);
  const action = useAction();
  const products = data?.products || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
          <input className={`${inputClass} pl-9`} placeholder="Name, SKU or brand" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${inputClass} sm:w-44`} value={stock} onChange={(e) => setStock(e.target.value)}>
          <option value="">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option>
        </select>
        {can('store.products') && <Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> New product</Button>}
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
                  <p className="text-sm font-bold mt-1">{p.price_range.from === p.price_range.to ? money(p.price_range.from) : `${money(p.price_range.from)} – ${money(p.price_range.to)}`}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                <Badge tone={p.status === 'published' ? 'emerald' : p.status === 'archived' ? 'stone' : 'amber'}>{p.status === 'published' ? 'In the store' : p.status === 'archived' ? 'Archived' : 'Draft'}</Badge>
                {p.track_stock ? <Badge tone={!p.in_stock ? 'red' : p.low_stock ? 'amber' : 'stone'}>{p.stock} in stock</Badge> : <Badge>Stock not counted</Badge>}
                {p.has_variants && <Badge tone="blue">{p.variants.length} options</Badge>}
                {p.is_featured && <Badge tone="brown">Featured</Badge>}
                <Badge>{p.sold_count} sold</Badge>
              </div>
              {can('store.products') && (
                <div className="flex gap-2 mt-3">
                  <Button variant="secondary" className="flex-1 !py-1.5 !text-xs" onClick={() => setEditing(p)}><Pencil className="w-3.5 h-3.5" /> Edit</Button>
                  {p.track_stock && <Button variant="soft" className="!py-1.5 !text-xs" onClick={() => setAdjusting(p)}><Boxes className="w-3.5 h-3.5" /> Stock</Button>}
                  <Button variant="danger" className="!py-1.5 !px-2.5" aria-label={`Remove ${p.name}`} onClick={() => window.confirm(`Remove ${p.name}? If it was ever ordered it is archived (its orders keep it).`) && action.run(p.id, async () => { await kitchenModulesApi.deleteProduct(p.id); reload(); })}><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {editing && <ProductForm product={editing} categories={categories.data?.categories || []} onCategoryAdded={categories.reload} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {adjusting && <StockForm product={adjusting} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); reload(); }} />}
    </div>
  );
}

const blankVariant = () => ({ name: '', sku: '', price_rwf: '', stock: 0, is_active: true });

const NEW_CATEGORY = '__new__';

function ProductForm({ product, categories: loaded, onCategoryAdded, onClose, onSaved }) {
  const isNew = !product.id;
  const [form, setForm] = useState({
    name: product.name || '',
    description: product.description || '',
    category_id: product.category_id || '',
    brand: product.brand || '',
    sku: product.sku || '',
    price_rwf: product.price_rwf ?? '',
    track_stock: product.track_stock ?? true,
    stock: 0,
    low_stock_threshold: product.low_stock_threshold ?? 0,
    is_featured: product.is_featured || false,
    status: product.status || 'draft',
  });
  const [variants, setVariants] = useState((product.variants || []).map((v) => ({ ...v })));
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
    const body = {
      ...form,
      price_rwf: Number(form.price_rwf || 0),
      low_stock_threshold: Number(form.low_stock_threshold || 0),
      category_id: form.category_id || null,
      variants: variants.filter((v) => String(v.name || '').trim()).map((v) => ({ ...(v.id ? { id: v.id } : {}), name: v.name, sku: v.sku, price_rwf: Number(v.price_rwf || 0), stock: Number(v.stock || 0), is_active: v.is_active !== false })),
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
          <Field label="Name" hint="The only thing you must fill in."><input className={inputClass} value={form.name} onChange={set('name')} placeholder="Espresso machine" /></Field>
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
          <Field label="Price (RWF)" hint={variants.length ? 'Each option below has its own price.' : 'Needed before it shows in the store; a draft can wait.'}><input className={inputClass} type="number" min="0" value={form.price_rwf} onChange={set('price_rwf')} /></Field>
          <Field label="Brand (optional)"><input className={inputClass} value={form.brand} onChange={set('brand')} /></Field>
          <Field label="SKU (optional)"><input className={inputClass} value={form.sku} onChange={set('sku')} /></Field>
          <Field label="Shown in the store">
            <select className={inputClass} value={form.status} onChange={set('status')}>
              <option value="draft">Draft (hidden)</option><option value="published">In the store</option><option value="archived">Archived</option>
            </select>
          </Field>
        </div>
        <Field label="Description (optional)"><textarea className={inputClass} rows={3} value={form.description} onChange={set('description')} /></Field>
        <Field label={product.image_url ? 'Replace the main photo' : 'Main photo (optional)'}>
          <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
        </Field>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.track_stock} onChange={set('track_stock')} /> Count stock</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.is_featured} onChange={set('is_featured')} /> Featured</label>
        </div>
        {form.track_stock && (
          <div className="grid sm:grid-cols-2 gap-3">
            {isNew && !variants.length && <Field label="Opening stock (optional)"><input className={inputClass} type="number" min="0" value={form.stock} onChange={set('stock')} /></Field>}
            <Field label="Warn me at (low stock, optional)"><input className={inputClass} type="number" min="0" value={form.low_stock_threshold} onChange={set('low_stock_threshold')} /></Field>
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
            </div>
          ))}
        </div>
        {!isNew && <ProductImages product={product} />}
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

function StockForm({ product, onClose, onSaved }) {
  const [form, setForm] = useState({ variant_id: product.variants?.[0]?.id || '', delta: '', reason: 'received', note: '' });
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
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
        {!product.has_variants && <p className="text-sm">{product.stock} in stock now.</p>}
        <Field label="Change" hint="Positive adds stock (e.g. 5), negative removes it (e.g. -2).">
          <input className={inputClass} type="number" value={form.delta} onChange={set('delta')} />
        </Field>
        <Field label="Why">
          <select className={inputClass} value={form.reason} onChange={set('reason')}>
            <option value="received">Received a delivery</option><option value="count">Stock count correction</option><option value="damaged">Damaged or expired</option><option value="returned">Returned by a customer</option><option value="other">Other</option>
          </select>
        </Field>
        <Field label="Note (optional)"><input className={inputClass} value={form.note} onChange={set('note')} /></Field>
        <ErrorNote message={action.error} />
        <Button className="w-full" busy={action.busy === 's'} onClick={() => action.run('s', async () => {
          await kitchenModulesApi.adjustProductStock(product.id, { ...form, delta: Number(form.delta), variant_id: product.has_variants ? form.variant_id : undefined });
          onSaved();
        })}>Save</Button>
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
      {can('store.products') && (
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
              {can('store.products') && (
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
