/**
 * Demo answers for the optional kitchen modules (backend KITCHEN_MODULES.md):
 * module settings, the product store, programmes & cohorts, the preview-first
 * reports and the platform's module controls. Same shapes as the backend,
 * simpler rules; state lives with the rest of the demo data in the browser.
 */
import { WEIGHT_OR_VOLUME, groceryItemFields, quantityLabel, unitFields, unitPrice } from './units';
import { isShopType, serviceOfType } from '../data/vendorTypes';
import { marketCatalog } from './marketCatalog';

const MODULES = [
  { key: 'store', label: 'Product store', description: 'Sell things next to your food (coffee machines, beans, cakes…), with stock and a shop page.', requires: [], default_on: false, areas: ['Products & categories', 'Variants & stock', 'Storefront & cart', 'Store orders & fulfilment'] },
  { key: 'programmes', label: 'Programmes & cohorts', description: 'Run training, classes or workshops: dates, places, applications and attendance.', requires: [], default_on: false, areas: ['Programmes', 'Cohorts', 'Applications', 'Participants & attendance'] },
  { key: 'big_events', label: 'Big events', description: 'Cater weddings, parties and office events: event packages, deposits and delivery to the venue.', requires: [], default_on: true, areas: ['Event packages & prices per plate', 'Event orders (deposit, then balance)', 'Delivery area & special deliveries'] },
  { key: 'advanced_reports', label: 'Advanced reports', description: 'Make detailed reports, download them as PDF or Excel, and keep copies.', requires: [], default_on: true, areas: ['Report preview by category', 'Excel export', 'Saved reports'] },
];
const CORE = ['Kitchen profile & settings', 'Staff, roles & permissions', 'Customers & loyalty', 'Menu', 'Orders & payments', 'Tables & QR ordering', 'Inventory, suppliers & purchase orders', 'Reservations', 'Delivery', 'Cashier tills', 'Reports'];
const SETTINGS = { programmes: { one_active_cohort: false } };
const APP_LABEL = { pending: 'Pending', under_review: 'Under review', approved: 'Approved', rejected: 'Rejected', waitlisted: 'Waitlisted', withdrawn: 'Withdrawn', draft: 'Draft', published: 'Published', applications_open: 'Applications open', applications_closed: 'Applications closed', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled', enrolled: 'Enrolled', archived: 'Archived' };
const DECISIONS = { pending: ['under_review', 'approved', 'rejected', 'waitlisted'], under_review: ['approved', 'rejected', 'waitlisted'], waitlisted: ['under_review', 'approved', 'rejected'] };
const CATEGORIES = [
  ['sales', 'Sales & revenue'], ['orders', 'Orders'], ['transactions', 'Financial transactions'], ['cashier', 'Cashier & till reconciliation'], ['inventory', 'Inventory'],
  ['staff', 'Staff performance'], ['bookings', 'Bookings'], ['programmes', 'Programmes & cohorts', 'programmes'], ['products', 'Product sales', 'store'], ['shop', 'Shop stock & suppliers', 'store'], ['customers', 'Customer activity'],
];
const PERIODS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['this_week', 'This week'], ['this_month', 'This month'], ['this_year', 'This year'], ['lifetime', 'Lifetime'], ['date', 'One day'], ['range', 'Date range']].map(([key, label]) => ({ key, label }));

/** A JSON body or a FormData (a form with a photo) as a plain object. */
function fields(body) {
  if (!body?.get) return body || {};
  const out = {};
  for (const [key, value] of body.entries()) {
    if (typeof value !== 'string') continue;
    try { out[key] = ['variants', 'questions'].includes(key) ? JSON.parse(value) : value; } catch { out[key] = value; }
  }
  return out;
}

/** The module data, created on first use (the seed already has the grocery shop's). */
export function ensureModuleData(state) {
  state.moduleData = state.moduleData || { kitchens: {}, unavailable: [], categories: [], products: [], programmes: [], cohorts: [], applications: [], participants: [], attendance: [], saved: [] };
  return state.moduleData;
}

export function moduleRoutes({ getState, me, fail, nextId, nowIso, findVendor }) {
  const db = () => ensureModuleData(getState());
  const market = marketCatalog({ getState, fail, nextId, nowIso });
  const kitchen = (vendorId) => {
    const d = db();
    d.kitchens[vendorId] = d.kitchens[vendorId] || { enabled: [], disabled: [], restricted: [], settings: {}, history: [] };
    return d.kitchens[vendorId];
  };
  const resolve = (vendorId) => {
    const k = kitchen(vendorId);
    return Object.fromEntries(MODULES.map((m) => {
      const available = !db().unavailable.includes(m.key) && !k.restricted.includes(m.key);
      const wanted = k.enabled.includes(m.key) ? true : k.disabled.includes(m.key) ? false : m.default_on;
      return [m.key, { available, active: available && wanted, chosen: null, reason: !available ? (db().unavailable.includes(m.key) ? 'unavailable_on_platform' : 'restricted_for_kitchen') : null }];
    }));
  };
  const settingsOf = (vendorId, key) => ({ ...(SETTINGS[key] || {}), ...(kitchen(vendorId).settings[key] || {}) });
  const listFor = (vendorId) => {
    const states = resolve(vendorId);
    return {
      modules: MODULES.map((m) => ({ ...m, ...states[m.key], settings: settingsOf(vendorId, m.key), has_settings: Boolean(SETTINGS[m.key]) })),
      core: CORE,
      active: MODULES.filter((m) => states[m.key].active).map((m) => m.key),
    };
  };
  const need = (vendorId, key, audience = 'kitchen') => {
    if (resolve(vendorId)[key]?.active) return;
    const label = MODULES.find((m) => m.key === key)?.label || 'This module';
    if (audience === 'public') fail(404, `This kitchen does not offer ${label.toLowerCase()}.`, 'MODULE_DISABLED');
    fail(403, `${label} is turned off for this kitchen. A kitchen administrator can turn it on in Settings → Modules.`, 'MODULE_DISABLED');
  };
  const vendorOf = (r, key) => {
    const vendor = me.vendor(r);
    if (key) need(vendor.id, key);
    return vendor;
  };

  /* ---------------- store helpers ---------------- */
  const available = (p, v = null) => (!p.track_stock ? null : v ? v.stock : p.variants.length ? p.variants.filter((x) => x.is_active !== false).reduce((s, x) => s + x.stock, 0) : p.stock);
  const productView = (p, staff = false) => {
    const prices = p.variants.length ? p.variants.map((v) => v.price_rwf) : [p.price_rwf];
    const left = available(p);
    return {
      ...p,
      category_name: db().categories.find((c) => c.id === p.category_id)?.name || '',
      price_range: { from: Math.min(...prices), to: Math.max(...prices) },
      images: [p.image_url, ...(p.images || [])].filter(Boolean),
      stock: p.track_stock ? left : null,
      in_stock: left === null || left > 0,
      has_variants: p.variants.length > 0,
      variants: p.variants.filter((v) => staff || v.is_active !== false).map((v) => ({ ...v, in_stock: !p.track_stock || v.stock > 0 })),
      low_stock: p.track_stock && left <= (p.low_stock_threshold || 0),
      unit: p.unit || 'piece',
      unit_amount: p.unit_amount || 1,
      step_label: quantityLabel(1, p.unit || 'piece', p.unit_amount || 1),
      unit_price_rwf: unitPrice(p.price_rwf, p.unit_amount || 1),
      sold_by_measure: WEIGHT_OR_VOLUME.includes(p.unit),
      stock_label: p.track_stock && left !== null ? quantityLabel(left, p.unit || 'piece', p.unit_amount || 1) : null,
    };
  };
  /** Stock history (GROCERIES): every change of a product's stock. */
  const logMove = (product, delta, reason, extra = {}) => {
    const d = db();
    d.movements = d.movements || [];
    d.movements.unshift({ id: nextId('mov'), product_id: product.id, delta, reason, at: nowIso(), by: extra.by || '', note: extra.note || '', order_number: extra.order_number || '', variant_name: extra.variant_name || '' });
  };
  const units = (b, current) => {
    try { return unitFields(b, current); } catch (e) { return fail(400, e.message, 'VALIDATION_ERROR'); }
  };
  /* ---------------- programme helpers ---------------- */
  const accepting = (c) => c.status === 'applications_open' || (c.status === 'published' && (c.applications_open_at || c.applications_close_at) && (!c.applications_open_at || c.applications_open_at <= nowIso()) && (!c.applications_close_at || c.applications_close_at > nowIso()));
  const cohortView = (c) => {
    const p = db().programmes.find((x) => x.id === c.programme_id);
    return { ...c, programme_title: p?.title, seats_left: c.capacity == null ? null : Math.max(0, c.capacity - c.enrolled_count), fee_rwf: c.fee_rwf ?? p?.price_rwf ?? null, status_label: APP_LABEL[c.status], accepting_applications: accepting(c) };
  };
  const programmeView = (p) => {
    const cohorts = db().cohorts.filter((c) => c.programme_id === p.id && !c.deleted);
    return { ...p, status_label: APP_LABEL[p.status], cohort_count: cohorts.length, open_cohorts: cohorts.filter(accepting).length };
  };
  const appView = (a) => ({
    ...a,
    programme_title: db().programmes.find((p) => p.id === a.programme_id)?.title,
    cohort_title: db().cohorts.find((c) => c.id === a.cohort_id)?.title,
    status_label: APP_LABEL[a.status],
    allowed_next_statuses: (DECISIONS[a.status] || []).map((s) => ({ id: s, label: APP_LABEL[s] })),
    balance_rwf: Math.max(0, a.fee_rwf - a.amount_paid_rwf),
    payments: a.payments || [],
    refunds: [],
  });
  const partView = (p) => ({
    ...p,
    programme_title: db().programmes.find((x) => x.id === p.programme_id)?.title,
    cohort_title: db().cohorts.find((c) => c.id === p.cohort_id)?.title,
    status_label: APP_LABEL[p.status],
    balance_rwf: Math.max(0, p.fee_rwf - p.amount_paid_rwf),
    payment_status: !p.fee_rwf ? 'not_required' : p.amount_paid_rwf >= p.fee_rwf ? 'paid' : p.amount_paid_rwf ? 'partially_paid' : 'unpaid',
  });

  /* ---------------- reports ---------------- */
  const buildReport = (vendor, q) => {
    const category = q.category || 'sales';
    const label = CATEGORIES.find((c) => c[0] === category)?.[1] || 'Sales & revenue';
    const orders = (getState().orders || []).filter((o) => o.vendor_id === vendor.id);
    const paid = orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled');
    const productTotal = (o) => (o.items || []).filter((i) => i.item_type === 'product').reduce((sum, i) => sum + (i.subtotal_rwf || i.price_rwf * i.quantity), 0);
    const withProducts = orders.filter((o) => productTotal(o) > 0);
    let summary;
    let rows;
    let columns;
    if (category === 'orders') {
      summary = [{ key: 'orders', label: 'Orders', value: orders.length, format: 'count' }, { key: 'cancelled', label: 'Cancelled', value: orders.filter((o) => o.status === 'cancelled').length, format: 'count' }];
      columns = [{ key: 'date', label: 'Date', format: 'datetime' }, { key: 'reference', label: 'Order', format: 'text' }, { key: 'total_rwf', label: 'Total', format: 'rwf' }, { key: 'state', label: 'State', format: 'text' }];
      rows = orders.map((o) => ({ date: o.created_at, reference: o.order_number, total_rwf: o.total_rwf, state: o.status }));
    } else if (category === 'products') {
      summary = [{ key: 'orders', label: 'Orders with products', value: withProducts.length, format: 'count' }, { key: 'revenue', label: 'Product revenue', value: withProducts.filter((o) => paid.includes(o)).reduce((sum, o) => sum + productTotal(o), 0), format: 'rwf' }];
      columns = [{ key: 'date', label: 'Date', format: 'datetime' }, { key: 'reference', label: 'Order', format: 'text' }, { key: 'products_rwf', label: 'Products total', format: 'rwf' }, { key: 'status', label: 'Status', format: 'text' }];
      rows = withProducts.map((o) => ({ date: o.created_at, reference: o.order_number, products_rwf: productTotal(o), status: o.status }));
    } else if (category === 'shop') {
      const stocked = db().products.filter((x) => x.vendor_id === vendor.id && x.status !== 'archived' && x.track_stock !== false);
      const value = (x) => (x.stock || 0) * (x.price_rwf || 0);
      summary = [{ key: 'products', label: 'Products on the shelf', value: stocked.filter((x) => (x.stock || 0) > 0).length, format: 'count' }, { key: 'value_retail', label: 'Stock value at selling price', value: stocked.reduce((sum, x) => sum + value(x), 0), format: 'rwf' }, { key: 'low', label: 'Low or out of stock', value: stocked.filter((x) => (x.stock || 0) <= (x.low_stock_threshold || 0)).length, format: 'count' }];
      columns = [{ key: 'reference', label: 'Product', format: 'text' }, { key: 'stock', label: 'In stock', format: 'count' }, { key: 'value_retail_rwf', label: 'Value at selling price', format: 'rwf' }];
      rows = stocked.map((x) => ({ reference: x.name, stock: x.stock || 0, value_retail_rwf: value(x) }));
    } else {
      const gross = paid.reduce((sum, o) => sum + (o.subtotal_rwf || o.total_rwf || 0), 0);
      summary = [{ key: 'gross', label: 'Gross sales', value: gross, format: 'rwf' }, { key: 'net', label: 'Net sales', value: gross, format: 'rwf' }, { key: 'sales_count', label: 'Paid sales', value: paid.length, format: 'count' }];
      columns = [{ key: 'date', label: 'Date', format: 'datetime' }, { key: 'reference', label: 'Reference', format: 'text' }, { key: 'amount_rwf', label: 'Revenue', format: 'rwf' }];
      rows = paid.map((o) => ({ date: o.created_at, reference: o.order_number, amount_rwf: o.subtotal_rwf || o.total_rwf }));
    }
    const search = (q.search || '').toLowerCase();
    const filtered = rows.filter((r) => !search || Object.values(r).some((v) => String(v).toLowerCase().includes(search)));
    const money = columns.filter((c) => c.format === 'rwf').map((c) => c.key);
    return {
      category,
      title: `${label} report`,
      kitchen: { id: vendor.id, name: vendor.name },
      period: { key: q.period || 'this_month', label: PERIODS.find((p) => p.key === q.period)?.label || 'This month', from: null, to: nowIso().slice(0, 10) },
      filters: { search: q.search || '' },
      generated_at: nowIso(),
      generated_by: 'Owner',
      summary,
      charts: [{ key: 'over_time', title: 'Over time', type: 'bar', format: money.length ? 'rwf' : 'count', series: filtered.slice(0, 12).map((r) => ({ label: String(r.reference), value: Number(r[money[0]] || 1) })) }],
      sections: [],
      records: { key: category, title: 'Records', columns, rows: filtered, total: filtered.length, unfiltered_total: rows.length, totals: Object.fromEntries(money.map((k) => [k, filtered.reduce((s, r) => s + (r[k] || 0), 0)])) },
      notes: ['Demo data: a simplified report. A real backend builds every category with its full rules.'],
    };
  };

  return [
    /* ---------------- modules ---------------- */
    ['GET', '/vendor/modules', (r) => listFor(me.vendor(r).id)],
    ['PUT', '/vendor/modules/:key', (r, p) => {
      const vendor = me.vendor(r);
      const k = kitchen(vendor.id);
      const states = resolve(vendor.id);
      if (!states[p.key]) fail(404, 'There is no such module.', 'MODULE_UNKNOWN');
      if (typeof r.body.enabled === 'boolean') {
        if (r.body.enabled && !states[p.key].available) fail(409, 'This module is not available for this kitchen.', 'MODULE_UNAVAILABLE');
        k.enabled = k.enabled.filter((x) => x !== p.key);
        k.disabled = k.disabled.filter((x) => x !== p.key);
        (r.body.enabled ? k.enabled : k.disabled).push(p.key);
      }
      if (r.body.settings) k.settings[p.key] = { ...(k.settings[p.key] || {}), ...r.body.settings };
      return listFor(vendor.id);
    }],
    ['GET', '/vendors/:id/modules', (r, p) => { const s = resolve(p.id); return { store: s.store.active, programmes: s.programmes.active }; }],

    /* ---------------- store: kitchen ---------------- */
    ['GET', '/vendor/store/categories', (r) => { const v = vendorOf(r, 'store'); return { categories: db().categories.filter((c) => c.vendor_id === v.id).map((c) => ({ ...c, product_count: db().products.filter((x) => x.category_id === c.id && x.status !== 'archived').length })) }; }],
    ['POST', '/vendor/store/categories', (r) => { const v = vendorOf(r, 'store'); const c = { id: nextId('pcat'), vendor_id: v.id, name: String(r.body.name || '').trim() || fail(400, 'name is required.', 'VALIDATION_ERROR'), description: '', sort_order: 0 }; db().categories.push(c); return { ...c, product_count: 0 }; }],
    ['PATCH', '/vendor/store/categories/:id', (r, p) => { vendorOf(r, 'store'); const c = db().categories.find((x) => x.id === p.id) || fail(404, 'Category not found.'); Object.assign(c, { name: r.body.name || c.name }); return c; }],
    ['DELETE', '/vendor/store/categories/:id', (r, p) => { vendorOf(r, 'store'); const d = db(); d.categories = d.categories.filter((x) => x.id !== p.id); d.products.forEach((x) => { if (x.category_id === p.id) x.category_id = null; }); return { id: p.id, deleted: true }; }],
    ['GET', '/vendor/store/products', (r) => {
      const v = vendorOf(r, 'store');
      const q = Object.fromEntries(r.query || []);
      let list = db().products.filter((x) => x.vendor_id === v.id && (q.status ? x.status === q.status : x.status !== 'archived'));
      if (q.search) list = list.filter((x) => `${x.name} ${x.sku} ${x.brand}`.toLowerCase().includes(q.search.toLowerCase()));
      const views = list.map((x) => productView(x, true)).filter((x) => (q.stock === 'low' ? x.low_stock : q.stock === 'out' ? x.track_stock && !x.in_stock : true));
      return { products: views, meta: { page: 1, limit: 200, total: views.length } };
    }],
    ['POST', '/vendor/store/products', (r) => {
      const v = vendorOf(r, 'store');
      const b = fields(r.body);
      if (!b.name) fail(400, 'name is required.', 'VALIDATION_ERROR');
      const product = { id: nextId('prod'), vendor_id: v.id, name: b.name, description: b.description || '', category_id: b.category_id || null, brand: b.brand || '', sku: b.sku || '', price_rwf: Number(b.price_rwf || 0), image_url: b.image_url || '', images: [], track_stock: b.track_stock !== false && b.track_stock !== 'false', stock: Number(b.stock || 0), low_stock_threshold: Number(b.low_stock_threshold || 0), is_featured: b.is_featured === true || b.is_featured === 'true', status: b.status || 'draft', sold_count: 0, rating_avg: 0, rating_count: 0, variants: (b.variants || []).map((x) => ({ id: nextId('var'), name: x.name, sku: x.sku || '', price_rwf: Number(x.price_rwf || 0), stock: Number(x.stock || 0), is_active: x.is_active !== false, attributes: x.attributes || {}, ...(x.image_url ? { image_url: x.image_url } : {}) })), created_at: nowIso(), unit: 'piece', unit_amount: 1 };
      Object.assign(product, units(b, product));
      market.apply(product, b);
      db().products.push(product);
      if (product.track_stock && product.stock > 0) logMove(product, product.stock, 'initial', { by: v.name });
      return productView(product, true);
    }],
    ['GET', '/vendor/store/products/:id', (r, p) => { vendorOf(r, 'store'); return productView(db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.'), true); }],
    ['PATCH', '/vendor/store/products/:id', (r, p) => {
      vendorOf(r, 'store');
      const product = db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.');
      const b = fields(r.body);
      ['name', 'description', 'brand', 'sku', 'status', 'category_id'].forEach((k) => { if (b[k] !== undefined) product[k] = b[k]; });
      ['price_rwf', 'low_stock_threshold'].forEach((k) => { if (b[k] !== undefined) product[k] = Number(b[k]); });
      if (b.track_stock !== undefined) product.track_stock = b.track_stock === true || b.track_stock === 'true';
      if (b.is_featured !== undefined) product.is_featured = b.is_featured === true || b.is_featured === 'true';
      Object.assign(product, units(b, product));
      if (b.variants) product.variants = b.variants.map((x) => { const kept = product.variants.find((y) => y.id === x.id); return { id: kept?.id || nextId('var'), name: x.name, sku: x.sku || '', price_rwf: Number(x.price_rwf || 0), stock: kept ? kept.stock : Number(x.stock || 0), is_active: x.is_active !== false, attributes: x.attributes || kept?.attributes || {}, ...((x.image_url ?? kept?.image_url) ? { image_url: x.image_url ?? kept.image_url } : {}) }; });
      market.apply(product, b);
      return productView(product, true);
    }],
    ['DELETE', '/vendor/store/products/:id', (r, p) => { vendorOf(r, 'store'); const product = db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.'); product.status = 'archived'; return { id: p.id, archived: true }; }],
    ['POST', '/vendor/store/products/:id/images', (r, p) => { vendorOf(r, 'store'); return productView(db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.'), true); }],
    ['DELETE', '/vendor/store/products/:id/images', (r, p) => { vendorOf(r, 'store'); const product = db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.'); if (product.image_url === r.body.image_url) product.image_url = ''; product.images = (product.images || []).filter((u) => u !== r.body.image_url); return productView(product, true); }],
    ['POST', '/vendor/store/products/:id/stock', (r, p) => {
      vendorOf(r, 'store');
      const product = db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.');
      const target = r.body.variant_id ? product.variants.find((v) => v.id === r.body.variant_id) : product;
      const delta = Number(r.body.delta);
      if (!target || !delta) fail(400, 'delta must be a whole number other than 0.', 'VALIDATION_ERROR');
      if (target.stock + delta < 0) fail(409, 'There is not that much in stock to remove.', 'NOT_ENOUGH_STOCK');
      target.stock += delta;
      const LABELS = { received: 'purchase', count: 'adjustment', damaged: 'waste', returned: 'return' };
      logMove(product, delta, LABELS[r.body.reason] || 'adjustment', { note: r.body.note, variant_name: target === product ? '' : target.name });
      return productView(product, true);
    }],
    ['GET', '/vendor/store/products/:id/stock-history', (r, p) => {
      vendorOf(r, 'store');
      const product = db().products.find((x) => x.id === p.id) || fail(404, 'Product not found.');
      const LABEL = { purchase: 'Received', adjustment: 'Counted / corrected', waste: 'Damaged or expired', return: 'Returned', order: 'Sold', order_cancelled: 'Order cancelled', substitution: 'Substitution', initial: 'Opening stock' };
      return {
        product: { id: product.id, name: product.name, unit: product.unit || 'piece', unit_amount: product.unit_amount || 1 },
        movements: (db().movements || []).filter((m) => m.product_id === product.id).map((m) => ({ ...m, delta_label: `${m.delta > 0 ? '+' : '-'}${quantityLabel(Math.abs(m.delta), product.unit || 'piece', product.unit_amount || 1)}`, reason_label: LABEL[m.reason] || m.reason, quantity_after: null })),
      };
    }],
    // GROCERIES: an item ran out. Replace it (only if the customer allowed it, never for more) or take it off.
    ['POST', '/vendor/store/orders/:id/items/:itemId/unavailable', (r, p) => {
      const v = vendorOf(r, 'store');
      const o = (getState().orders || []).find((x) => x.id === p.id && x.vendor_id === v.id) || fail(404, 'Order not found.');
      if (['delivered', 'cancelled'].includes(o.status) || o.store_status === 'ready') fail(409, 'This order is already packed or finished: it can no longer change.', 'ORDER_LOCKED');
      const item = o.items.find((i) => i.id === p.itemId && i.item_type === 'product' && !i.cancelled) || fail(404, 'That item is not in this order.', 'ITEM_NOT_FOUND');
      const back = (prod, qty, variantId, reason) => {
        const target = prod && (variantId ? prod.variants.find((x) => x.id === variantId) : prod);
        if (prod?.track_stock && target) { target.stock += qty; logMove(prod, qty, reason, { order_number: o.order_number }); }
      };
      const original = db().products.find((x) => x.id === item.product_id);
      let reduction;
      if (r.body.substitute_product_id) {
        if (!['similar', 'ask'].includes(item.substitution)) fail(409, 'The customer asked not to replace this item. Take it off instead.', 'SUBSTITUTION_NOT_ALLOWED');
        if (item.proposed_substitute) fail(409, 'A replacement is already waiting for the customer. Take the item off to cancel it.', 'SUBSTITUTE_PENDING');
        const sub = db().products.find((x) => x.id === r.body.substitute_product_id && x.vendor_id === v.id && x.status === 'published') || fail(404, 'That replacement is not in your shop.', 'PRODUCT_NOT_FOUND');
        const variant = r.body.substitute_variant_id ? sub.variants.find((x) => x.id === r.body.substitute_variant_id) : null;
        if (sub.variants.length && !variant) fail(400, 'Pick an option of the replacement.', 'VALIDATION_ERROR');
        const price = variant ? variant.price_rwf : sub.price_rwf;
        const target = variant || sub;
        if (sub.track_stock && target.stock < item.quantity) fail(409, `Not enough ${sub.name} in stock.`, 'NOT_ENOUGH_STOCK');
        if (item.substitution === 'ask') {
          // Offered: its stock is set aside and the customer answers (POST /orders/:id/items/:itemId/substitution).
          if (sub.track_stock) { target.stock -= item.quantity; logMove(sub, -item.quantity, 'substitution', { order_number: o.order_number }); }
          item.proposed_substitute = { product_id: sub.id, variant_id: variant?.id || null, name: variant ? `${sub.name} (${variant.name})` : sub.name, image_url: sub.image_url || '', unit: sub.unit || 'piece', unit_amount: sub.unit_amount || 1, price_rwf: price, subtotal_rwf: price * item.quantity, proposed_at: new Date().toISOString() };
          return { order_id: o.id, proposed: true, cancelled: false, refund_rwf: 0, total_rwf: o.total_rwf };
        }
        const charged = Math.min(item.subtotal_rwf, price * item.quantity);
        reduction = item.subtotal_rwf - charged;
        back(original, item.quantity, item.variant_id, 'order_cancelled');
        if (sub.track_stock) { target.stock -= item.quantity; logMove(sub, -item.quantity, 'substitution', { order_number: o.order_number }); }
        Object.assign(item, { substituted_for: item.name, name: variant ? `${sub.name} (${variant.name})` : sub.name, product_id: sub.id, variant_id: variant?.id || null, image_url: sub.image_url, unit: sub.unit || 'piece', unit_amount: sub.unit_amount || 1, price_rwf: Math.round(charged / item.quantity), subtotal_rwf: charged });
      } else {
        reduction = item.subtotal_rwf;
        back(original, item.quantity, item.variant_id, 'order_cancelled');
        if (item.proposed_substitute) {
          back(db().products.find((x) => x.id === item.proposed_substitute.product_id), item.quantity, item.proposed_substitute.variant_id, 'substitution');
          item.proposed_substitute = null;
        }
        item.cancelled = true;
        item.service_status = 'cancelled';
      }
      o.subtotal_rwf -= reduction;
      o.total_rwf -= reduction;
      const left = o.items.filter((i) => !i.cancelled);
      if (!left.length) {
        o.status = 'cancelled';
        o.store_status = 'cancelled';
        o.cancel_reason = 'Nothing in the order was available.';
        return { order_id: o.id, cancelled: true, refund_rwf: o.payment_status === 'paid' ? o.total_rwf + reduction : 0 };
      }
      return { order_id: o.id, cancelled: false, refund_rwf: o.payment_status === 'paid' ? reduction : 0, total_rwf: o.total_rwf };
    }],
    // Selling at the till needs a real shop (an open till, stock and bills).
    ['GET', '/vendor/store/till/lookup', () => fail(404, 'The till works in a live shop, not in the demo.', 'DEMO_ONLY')],
    ['POST', '/vendor/store/till/sales', () => fail(409, 'The till works in a live shop, not in the demo.', 'DEMO_ONLY')],
    // Stocktakes and returns: listed empty in the demo; starting or recording one needs a real shop.
    ['GET', '/vendor/store/stocktakes', (r) => { vendorOf(r, 'store'); return { stocktakes: [] }; }],
    ['POST', '/vendor/store/stocktakes', (r) => { vendorOf(r, 'store'); fail(409, 'Stocktakes work in a live shop, not in the demo.', 'DEMO_ONLY'); }],
    ['GET', '/vendor/store/stocktakes/:id', (r) => { vendorOf(r, 'store'); fail(404, 'Stocktake not found.', 'STOCKTAKE_NOT_FOUND'); }],
    ['PATCH', '/vendor/store/stocktakes/:id/counts', () => fail(404, 'Stocktake not found.', 'STOCKTAKE_NOT_FOUND')],
    ['POST', '/vendor/store/stocktakes/:id/submit', () => fail(404, 'Stocktake not found.', 'STOCKTAKE_NOT_FOUND')],
    ['POST', '/vendor/store/stocktakes/:id/send-back', () => fail(404, 'Stocktake not found.', 'STOCKTAKE_NOT_FOUND')],
    ['POST', '/vendor/store/stocktakes/:id/approve', () => fail(404, 'Stocktake not found.', 'STOCKTAKE_NOT_FOUND')],
    ['POST', '/vendor/store/stocktakes/:id/cancel', () => fail(404, 'Stocktake not found.', 'STOCKTAKE_NOT_FOUND')],
    ['GET', '/vendor/store/returns', (r) => { vendorOf(r, 'store'); return { returns: [] }; }],
    ['GET', '/vendor/store/orders/:id/returnable', (r) => { vendorOf(r, 'store'); return { eligible: false, why_not: 'Returns work in a live shop, not in the demo.', refund_via: 'app', lines: [] }; }],
    ['POST', '/vendor/store/returns', () => fail(409, 'Returns work in a live shop, not in the demo.', 'DEMO_ONLY')],
    ['POST', '/vendor/store/returns/:id/approve', () => fail(404, 'Return not found.', 'RETURN_NOT_FOUND')],
    ['POST', '/vendor/store/returns/:id/reject', () => fail(404, 'Return not found.', 'RETURN_NOT_FOUND')],
    // Batches expiring soon (the demo records none: an empty list).
    ['GET', '/vendor/store/expiring', (r) => {
      vendorOf(r, 'store');
      return { days: Number(new URLSearchParams(r.query || '').get?.('days') || 30), batches: [] };
    }],
    // GROCERIES: a line sold by weight, weighed while picking. Pays for what was weighed, never more.
    ['POST', '/vendor/store/orders/:id/items/:itemId/weight', (r, p) => {
      const v = vendorOf(r, 'store');
      const o = (getState().orders || []).find((x) => x.id === p.id && x.vendor_id === v.id) || fail(404, 'Order not found.');
      const item = o.items.find((i) => i.id === p.itemId && i.item_type === 'product' && !i.cancelled) || fail(404, 'That item is not in this order.', 'ITEM_NOT_FOUND');
      if (!WEIGHT_OR_VOLUME.includes(item.unit)) fail(400, `${item.name} is not weighed.`, 'VALIDATION_ERROR');
      if (item.actual_amount != null) fail(409, 'This item was already weighed.', 'ALREADY_WEIGHED');
      const ordered = item.quantity * (item.unit_amount || 1);
      const amount = Math.round(Number(r.body.actual_amount) * 1000) / 1000;
      if (!(amount > 0 && amount <= ordered * 2)) fail(400, `Type what you weighed in ${item.unit}.`, 'VALIDATION_ERROR', { actual_amount: 'a number' });
      const subtotal = Math.min(item.subtotal_rwf, Math.round((item.price_rwf / (item.unit_amount || 1)) * amount));
      const reduction = item.subtotal_rwf - subtotal;
      Object.assign(item, { actual_amount: amount, subtotal_rwf: subtotal, price_rwf: Math.floor(subtotal / item.quantity) });
      o.subtotal_rwf -= reduction;
      o.total_rwf -= reduction;
      return { order_id: o.id, cancelled: false, refund_rwf: o.payment_status === 'paid' ? reduction : 0, total_rwf: o.total_rwf, actual_amount: amount, actual_label: `${amount} ${item.unit}` };
    }],
    // Store orders are the normal orders that have products: here only their store part moves.
    ['GET', '/vendor/store/orders', (r) => {
      const v = vendorOf(r, 'store');
      const q = Object.fromEntries(r.query || []);
      const STEP = { pending: 'New', accepted: 'Confirmed', preparing: 'Packing', ready: 'Ready', cancelled: 'Cancelled' };
      const NEXT = { pending: ['accepted', 'preparing', 'ready'], accepted: ['preparing', 'ready'], preparing: ['ready'] };
      const mine = (getState().orders || []).filter((o) => o.vendor_id === v.id && o.store_status);
      const list = mine.filter((o) => (q.status === 'open' ? ['pending', 'accepted', 'preparing'].includes(o.store_status) : q.status ? o.store_status === q.status : true));
      const counts = {};
      mine.forEach((o) => { counts[o.store_status] = (counts[o.store_status] || 0) + 1; });
      return {
        orders: list.map((o) => ({
          id: o.id,
          order_number: o.order_number,
          created_at: o.created_at,
          customer_name: '',
          fulfillment: o.fulfillment,
          fulfillment_label: o.fulfillment === 'pickup' ? 'Pickup' : 'Delivery',
          status: o.status,
          payment_status: o.payment_status,
          payment_hold: false,
          total_rwf: o.total_rwf,
          store_ticket: { id: `${o.id}-store`, kind: 'store', code: `S${o.order_number.slice(-4)}`, status: o.store_status, status_label: STEP[o.store_status], allowed_next_statuses: (NEXT[o.store_status] || []).map((id) => ({ id, label: STEP[id] })) },
          other_items: o.items.filter((i) => i.item_type !== 'product').map((i) => ({ name: i.name, quantity: i.quantity })),
          lines: o.items.filter((i) => i.item_type === 'product').map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, price_rwf: i.price_rwf, subtotal_rwf: i.subtotal_rwf, image_url: i.image_url, product_id: i.product_id, cancelled: Boolean(i.cancelled), ...groceryItemFields(i) })),
          service: o.service || 'food',
        })),
        counts,
        meta: { page: 1, limit: 100, total: list.length },
      };
    }],
    ['PATCH', '/vendor/store/orders/:id/status', (r, p) => {
      vendorOf(r, 'store');
      const o = (getState().orders || []).find((x) => x.id === p.id && x.store_status) || fail(404, 'This order has no store products.');
      const waiting = o.items.filter((i) => !i.cancelled && i.proposed_substitute);
      if (r.body.status === 'ready' && waiting.length) fail(409, `Waiting for the customer to answer about ${waiting.map((i) => i.name).join(', ')}.`, 'WAITING_FOR_CUSTOMER');
      o.store_status = r.body.status;
      return { id: o.id, store_ticket: { status: o.store_status } };
    }],

    /* ---------------- store: customers ---------------- */
    ['GET', '/vendors/:id/store', (r, p) => {
      need(p.id, 'store', 'public');
      const q = Object.fromEntries(r.query || []);
      let list = db().products.filter((x) => x.vendor_id === p.id && x.status === 'published');
      if (q.category_id) list = list.filter((x) => x.category_id === q.category_id);
      if (q.search) list = list.filter((x) => `${x.name} ${x.brand}`.toLowerCase().includes(q.search.toLowerCase()));
      return {
        vendor: {
          id: p.id, name: findVendor(p.id)?.name || '', vendor_type: findVendor(p.id)?.vendor_type || '', service: serviceOfType(findVendor(p.id)?.vendor_type),
          banner_image_url: findVendor(p.id)?.banner_image_url || null, avatar_url: findVendor(p.id)?.profile_image_url || findVendor(p.id)?.avatar_url || null,
          neighborhood: findVendor(p.id)?.neighborhood || null, rating: findVendor(p.id)?.rating || 0, is_open: findVendor(p.id)?.is_open !== false,
        },
        categories: db().categories.filter((c) => c.vendor_id === p.id),
        products: list.map((x) => productView(x)),
      };
    }],
    // MARKETPLACE: Marketplace shops and every kitchen store's published products (grocery shops have Groceries).
    ['GET', '/marketplace/products', (r) => {
      const q = Object.fromEntries(r.query || []);
      const term = String(q.q || '').trim().toLowerCase();
      const kitchens = new Map((getState().vendors || []).filter((v) => v.status === 'approved' && (isShopType(v.vendor_type) || (serviceOfType(v.vendor_type) !== 'grocery' && resolve(v.id).store?.active))).map((v) => [v.id, v]));
      let list = db().products.filter((x) => kitchens.has(x.vendor_id) && x.status === 'published');
      if (term.length >= 2) list = list.filter((x) => `${x.name} ${x.brand} ${x.description || ''} ${x.sku || ''} ${x.specs?.model || ''}`.toLowerCase().includes(term));
      const browsed = market.browse(list, q);
      list = browsed.list;
      const limit = Math.min(60, Number(q.limit) || 24);
      const page = Math.max(1, Number(q.page) || 1);
      return {
        products: list.slice((page - 1) * limit, page * limit).map((x) => {
          const k = kitchens.get(x.vendor_id);
          return { ...productView(x), kitchen: { id: k.id, name: k.name, is_open: k.is_open !== false, service: serviceOfType(k.vendor_type), is_shop: isShopType(k.vendor_type) } };
        }),
        meta: { page, limit, total: list.length },
        ...browsed.extra,
      };
    }],
    ['GET', '/vendors/:id/store/products/:productId', (r, p) => {
      need(p.id, 'store', 'public');
      const product = db().products.find((x) => x.id === p.productId && x.status === 'published') || fail(404, 'Product not found.');
      const catalog = market.describe(product);
      return { ...productView(product), ...(catalog ? { catalog } : {}) };
    }],
    ...market.routes,
    // Buying: products go in the normal cart (POST /cart) and check out with the dishes.

    /* ---------------- programmes: kitchen ---------------- */
    ['GET', '/vendor/programmes', (r) => { const v = vendorOf(r, 'programmes'); const list = db().programmes.filter((x) => x.vendor_id === v.id && x.status !== 'archived'); return { programmes: list.map(programmeView), types: [...new Set(list.map((x) => x.type).filter(Boolean))] }; }],
    ['POST', '/vendor/programmes', (r) => {
      const v = vendorOf(r, 'programmes');
      const b = fields(r.body);
      if (!b.title) fail(400, 'Give the programme a title.', 'VALIDATION_ERROR');
      const p = { id: nextId('prog'), vendor_id: v.id, title: b.title, type: b.type || '', description: b.description || '', duration_text: b.duration_text || '', price_rwf: b.price_rwf === null || b.price_rwf === '' || b.price_rwf === undefined ? null : Number(b.price_rwf), application_fee_rwf: Number(b.application_fee_rwf || 0), instructor: b.instructor || '', location: b.location || '', cover_image_url: '', status: b.status || 'draft', questions: (typeof b.questions === 'string' ? JSON.parse(b.questions || '[]') : b.questions || []).filter((q) => String(q.label || '').trim()).map((q, i) => ({ id: q.id || `q${i + 1}`, label: q.label, kind: q.kind || 'text', options: q.options || [], required: Boolean(q.required) })), created_at: nowIso() };
      db().programmes.push(p);
      return { ...programmeView(p), cohorts: [] };
    }],
    ['GET', '/vendor/programmes/:id', (r, p) => { vendorOf(r, 'programmes'); const prog = db().programmes.find((x) => x.id === p.id) || fail(404, 'Programme not found.'); return { ...programmeView(prog), cohorts: db().cohorts.filter((c) => c.programme_id === prog.id && !c.deleted).map(cohortView) }; }],
    ['PATCH', '/vendor/programmes/:id', (r, p) => { vendorOf(r, 'programmes'); const prog = db().programmes.find((x) => x.id === p.id) || fail(404, 'Programme not found.'); const b = fields(r.body); Object.assign(prog, b, { price_rwf: b.price_rwf === undefined ? prog.price_rwf : b.price_rwf === null || b.price_rwf === '' ? null : Number(b.price_rwf) }); return programmeView(prog); }],
    ['DELETE', '/vendor/programmes/:id', (r, p) => { vendorOf(r, 'programmes'); const prog = db().programmes.find((x) => x.id === p.id) || fail(404, 'Programme not found.'); prog.status = 'archived'; return { id: p.id, archived: true }; }],
    ['GET', '/vendor/cohorts', (r) => { const v = vendorOf(r, 'programmes'); const q = Object.fromEntries(r.query || []); return { cohorts: db().cohorts.filter((c) => c.vendor_id === v.id && !c.deleted && (!q.programme_id || c.programme_id === q.programme_id)).map(cohortView) }; }],
    ['POST', '/vendor/cohorts', (r) => {
      const v = vendorOf(r, 'programmes');
      const places = r.body.capacity === null || r.body.capacity === '' || r.body.capacity === undefined ? null : Number(r.body.capacity);
      if (places !== null && !(places >= 1)) fail(400, 'Places must be at least 1, or left empty for no limit.', 'VALIDATION_ERROR');
      if (r.body.start_date && r.body.end_date && r.body.end_date < r.body.start_date) fail(400, 'The end date is before the start date.', 'VALIDATION_ERROR');
      const c = { id: nextId('coh'), vendor_id: v.id, programme_id: r.body.programme_id, title: r.body.title || (r.body.start_date ? `Starting ${r.body.start_date}` : `Cohort ${db().cohorts.filter((x) => x.programme_id === r.body.programme_id).length + 1}`), description: r.body.description || '', start_date: r.body.start_date || null, end_date: r.body.end_date || null, applications_open_at: r.body.applications_open_at || null, applications_close_at: r.body.applications_close_at || null, capacity: places, enrolled_count: 0, fee_rwf: r.body.fee_rwf ?? null, instructor: r.body.instructor || '', location: r.body.location || '', status: r.body.status || 'draft', created_at: nowIso() };
      db().cohorts.push(c);
      return cohortView(c);
    }],
    ['GET', '/vendor/cohorts/:id', (r, p) => { vendorOf(r, 'programmes'); return cohortView(db().cohorts.find((c) => c.id === p.id) || fail(404, 'Cohort not found.')); }],
    ['PATCH', '/vendor/cohorts/:id', (r, p) => { vendorOf(r, 'programmes'); const c = db().cohorts.find((x) => x.id === p.id) || fail(404, 'Cohort not found.'); if (r.body.capacity != null && r.body.capacity !== '' && Number(r.body.capacity) < c.enrolled_count) fail(409, `${c.enrolled_count} people are already enrolled.`, 'CAPACITY_BELOW_ENROLLED'); Object.assign(c, r.body, r.body.capacity !== undefined ? { capacity: r.body.capacity === null || r.body.capacity === '' ? null : Number(r.body.capacity) } : {}); return cohortView(c); }],
    ['DELETE', '/vendor/cohorts/:id', (r, p) => { vendorOf(r, 'programmes'); const c = db().cohorts.find((x) => x.id === p.id) || fail(404, 'Cohort not found.'); if (db().applications.some((a) => a.cohort_id === c.id)) fail(409, 'This cohort has applications. Cancel it instead.', 'COHORT_IN_USE'); c.deleted = true; return { id: p.id, deleted: true }; }],
    ['GET', '/vendor/cohorts/:id/attendance', (r, p) => {
      vendorOf(r, 'programmes');
      const c = db().cohorts.find((x) => x.id === p.id) || fail(404, 'Cohort not found.');
      const date = (r.query?.get?.('date')) || nowIso().slice(0, 10);
      const people = db().participants.filter((x) => x.cohort_id === c.id && x.status !== 'withdrawn');
      return { cohort: { id: c.id, title: c.title }, date, recorded_dates: [...new Set(db().attendance.filter((a) => a.cohort_id === c.id).map((a) => a.date))], rows: people.map((x) => { const m = db().attendance.find((a) => a.participant_id === x.id && a.date === date); return { participant_id: x.id, full_name: x.full_name, status: m?.status || null, note: m?.note || '', edited: Boolean(m?.edits?.length) }; }) };
    }],
    ['POST', '/vendor/cohorts/:id/attendance', (r, p) => {
      vendorOf(r, 'programmes');
      for (const e of r.body.entries || []) {
        const existing = db().attendance.find((a) => a.participant_id === e.participant_id && a.date === r.body.date);
        if (existing && existing.status !== e.status) {
          if (!r.body.reason) fail(400, 'Say why you are changing a recorded mark.', 'VALIDATION_ERROR');
          existing.edits.push({ from: existing.status, to: e.status, reason: r.body.reason, at: nowIso() });
          existing.status = e.status;
        } else if (!existing) db().attendance.push({ cohort_id: p.id, participant_id: e.participant_id, date: r.body.date, status: e.status, note: '', edits: [] });
        const person = db().participants.find((x) => x.id === e.participant_id);
        if (person?.status === 'enrolled') person.status = 'in_progress';
      }
      return { cohort: { id: p.id }, date: r.body.date, recorded_dates: [], rows: [] };
    }],
    ['GET', '/vendor/programme-applications', (r) => {
      const v = vendorOf(r, 'programmes');
      const q = Object.fromEntries(r.query || []);
      const list = db().applications.filter((a) => a.vendor_id === v.id && (!q.status || a.status === q.status) && (!q.search || `${a.full_name} ${a.phone} ${a.email} ${a.reference}`.toLowerCase().includes(q.search.toLowerCase())));
      return { applications: list.map(appView), meta: { page: 1, limit: 100, total: list.length } };
    }],
    ['GET', '/vendor/programme-applications/:id', (r, p) => { vendorOf(r, 'programmes'); return appView(db().applications.find((a) => a.id === p.id) || fail(404, 'Application not found.')); }],
    ['POST', '/vendor/programme-applications/:id/decision', (r, p) => {
      vendorOf(r, 'programmes');
      const a = db().applications.find((x) => x.id === p.id) || fail(404, 'Application not found.');
      const next = r.body.status;
      if (!(DECISIONS[a.status] || []).includes(next)) fail(409, 'This application can no longer change like that.', 'INVALID_APPLICATION_TRANSITION');
      if (next === 'approved') {
        const c = db().cohorts.find((x) => x.id === a.cohort_id);
        if (c.capacity != null && c.enrolled_count >= c.capacity) fail(409, `"${c.title}" is full. Waitlist this applicant or raise the capacity.`, 'COHORT_FULL');
        c.enrolled_count += 1;
        const prog = db().programmes.find((x) => x.id === a.programme_id);
        const part = { id: nextId('part'), vendor_id: a.vendor_id, programme_id: a.programme_id, cohort_id: a.cohort_id, application_id: a.id, full_name: a.full_name, phone: a.phone, email: a.email, location: a.location, enrolled_at: nowIso(), status: 'enrolled', progress_percent: 0, fee_rwf: c.fee_rwf ?? prog?.price_rwf ?? 0, amount_paid_rwf: 0, refunded_rwf: 0, payments: [], refunds: [], certificate: null, history: [{ status: 'enrolled', label: 'Enrolled', at: nowIso(), by: 'Owner', note: 'Application approved' }] };
        db().participants.push(part);
        a.participant_id = part.id;
      }
      a.status = next;
      a.history.push({ status: next, label: APP_LABEL[next], at: nowIso(), by: 'Owner', note: r.body.note || '' });
      return appView(a);
    }],
    ['GET', '/vendor/participants', (r) => { const v = vendorOf(r, 'programmes'); const q = Object.fromEntries(r.query || []); const list = db().participants.filter((x) => x.vendor_id === v.id && (!q.cohort_id || x.cohort_id === q.cohort_id) && (!q.status || x.status === q.status)); return { participants: list.map(partView), meta: { page: 1, limit: 200, total: list.length } }; }],
    ['GET', '/vendor/participants/:id', (r, p) => {
      vendorOf(r, 'programmes');
      const part = db().participants.find((x) => x.id === p.id) || fail(404, 'Participant not found.');
      const marks = db().attendance.filter((a) => a.participant_id === part.id);
      const count = (s) => marks.filter((m) => m.status === s).length;
      return { ...partView(part), attendance: marks.map((m) => ({ date: m.date, status: m.status, note: m.note, edits: m.edits })), attendance_summary: { present: count('present'), late: count('late'), absent: count('absent'), excused: count('excused'), sessions: marks.length }, other_enrolments: [] };
    }],
    ['PATCH', '/vendor/participants/:id', (r, p) => {
      vendorOf(r, 'programmes');
      const part = db().participants.find((x) => x.id === p.id) || fail(404, 'Participant not found.');
      if (r.body.progress_percent !== undefined) part.progress_percent = Number(r.body.progress_percent);
      if (r.body.status && r.body.status !== part.status) {
        if (r.body.status === 'withdrawn') { const c = db().cohorts.find((x) => x.id === part.cohort_id); if (c) c.enrolled_count = Math.max(0, c.enrolled_count - 1); }
        if (r.body.status === 'completed') part.progress_percent = 100;
        part.status = r.body.status;
        part.history.push({ status: r.body.status, label: APP_LABEL[r.body.status], at: nowIso(), by: 'Owner', note: r.body.note || '' });
      }
      if (r.body.issue_certificate) part.certificate = { number: `CERT-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`, title: r.body.certificate_title || '', issued_at: nowIso() };
      return { ...partView(part), attendance: [], attendance_summary: { present: 0, late: 0, absent: 0, excused: 0, sessions: 0 }, other_enrolments: [] };
    }],

    /* ---------------- programmes: public ---------------- */
    ['GET', '/vendors/:id/programmes', (r, p) => {
      need(p.id, 'programmes', 'public');
      return { programmes: db().programmes.filter((x) => x.vendor_id === p.id && x.status === 'published').map((x) => ({ ...programmeView(x), cohorts: db().cohorts.filter((c) => c.programme_id === x.id && !c.deleted && !['draft', 'cancelled', 'completed'].includes(c.status)).map(cohortView) })) };
    }],
    ['GET', '/vendors/:id/programmes/:programmeId', (r, p) => {
      need(p.id, 'programmes', 'public');
      const x = db().programmes.find((y) => y.id === p.programmeId && y.status === 'published') || fail(404, 'Programme not found.');
      return { ...programmeView(x), cohorts: db().cohorts.filter((c) => c.programme_id === x.id && !c.deleted).map(cohortView) };
    }],
    ['POST', '/vendors/:id/programme-applications', (r, p) => {
      need(p.id, 'programmes', 'public');
      let c = r.body.cohort_id ? db().cohorts.find((x) => x.id === r.body.cohort_id) : db().cohorts.find((x) => x.programme_id === r.body.programme_id && !x.deleted && accepting(x));
      if (!c && !r.body.cohort_id && db().programmes.some((x) => x.id === r.body.programme_id)) {
        c = { id: nextId('coh'), vendor_id: p.id, programme_id: r.body.programme_id, title: 'Next intake', description: '', start_date: null, end_date: null, applications_open_at: null, applications_close_at: null, capacity: null, enrolled_count: 0, fee_rwf: null, instructor: '', location: '', status: 'applications_open', created_at: nowIso() };
        db().cohorts.push(c);
      }
      if (!c) fail(404, 'Cohort not found.');
      if (!accepting(c)) fail(409, 'This cohort is not taking applications right now.', 'APPLICATIONS_CLOSED');
      if (!r.body.full_name) fail(400, 'full_name is required.', 'VALIDATION_ERROR');
      if (!r.body.phone && !r.body.email) fail(400, 'Give a phone number or an email so the kitchen can reach you.', 'VALIDATION_ERROR');
      let customerId = null;
      try { customerId = me.customer(r).id; } catch { customerId = null; }
      const prog = db().programmes.find((x) => x.id === c.programme_id);
      const status = c.capacity != null && c.enrolled_count >= c.capacity ? 'waitlisted' : 'pending';
      const a = { id: nextId('app'), vendor_id: p.id, programme_id: c.programme_id, cohort_id: c.id, reference: `APP-${String(Date.now()).slice(-6)}`, customer_id: customerId, full_name: r.body.full_name, phone: r.body.phone || '', email: r.body.email || '', location: r.body.location || '', notes: r.body.notes || '', answers: (prog?.questions || []).map((q) => ({ question_id: q.id, label: q.label, answer: r.body.answers?.[q.id] || '' })), status, staff_notes: '', fee_rwf: prog?.application_fee_rwf || 0, amount_paid_rwf: 0, payments: [], history: [{ status, label: APP_LABEL[status], at: nowIso(), by: r.body.full_name, note: 'Submitted' }], created_at: nowIso() };
      db().applications.unshift(a);
      return appView(a);
    }],
    ['GET', '/programme-applications', (r) => { const customer = me.customer(r); return { applications: db().applications.filter((a) => a.customer_id === customer.id).map((a) => ({ ...appView(a), vendor_name: findVendor(a.vendor_id)?.name || '', can_withdraw: ['pending', 'under_review', 'waitlisted'].includes(a.status) })) }; }],
    ['POST', '/programme-applications/:id/withdraw', (r, p) => { const customer = me.customer(r); const a = db().applications.find((x) => x.id === p.id && x.customer_id === customer.id) || fail(404, 'Application not found.'); if (!['pending', 'under_review', 'waitlisted'].includes(a.status)) fail(409, 'This application can no longer be withdrawn.', 'CANNOT_WITHDRAW'); a.status = 'withdrawn'; return { id: a.id, status: a.status, status_label: 'Withdrawn' }; }],

    /* ---------------- reports ---------------- */
    ['GET', '/vendor/reports/catalogue', (r) => {
      const v = me.vendor(r);
      const states = resolve(v.id);
      return {
        periods: PERIODS,
        categories: CATEGORIES.filter(([, , mod]) => !mod || states[mod].active).map(([key, label]) => ({ key, label, available: true, reason: null })),
        can_export_pdf: true,
        can_export_excel: states.advanced_reports.active,
        can_save: states.advanced_reports.active,
        can_view_saved: states.advanced_reports.active,
      };
    }],
    ['GET', '/vendor/reports/preview', (r) => {
      const v = me.vendor(r);
      const q = Object.fromEntries(r.query || []);
      const report = buildReport(v, q);
      const limit = Number(q.limit) || 25;
      const page = Number(q.page) || 1;
      return { ...report, records: { ...report.records, rows: report.records.rows.slice((page - 1) * limit, page * limit), page, limit } };
    }],
    ['GET', '/vendor/reports/export/pdf', () => fail(501, 'Downloads need a real backend. The demo shows the preview only.', 'DEMO_NOT_AVAILABLE')],
    ['GET', '/vendor/reports/export/excel', () => fail(501, 'Downloads need a real backend. The demo shows the preview only.', 'DEMO_NOT_AVAILABLE')],
    ['GET', '/vendor/reports/saved', (r) => { const v = me.vendor(r); return { reports: db().saved.filter((s) => s.vendor_id === v.id).map(({ report, ...rest }) => rest) }; }],
    ['POST', '/vendor/reports/saved', (r) => {
      const v = me.vendor(r);
      const report = buildReport(v, r.body);
      const s = { id: nextId('rep'), vendor_id: v.id, category: report.category, category_label: CATEGORIES.find((c) => c[0] === report.category)?.[1], title: r.body.title || report.title, period: report.period, filters: report.filters, generated_by: 'Owner', generated_at: nowIso(), report };
      db().saved.unshift(s);
      const { report: _r, ...rest } = s;
      return rest;
    }],
    ['GET', '/vendor/reports/saved/:id', (r, p) => { me.vendor(r); return db().saved.find((s) => s.id === p.id) || fail(404, 'Saved report not found.'); }],
    ['DELETE', '/vendor/reports/saved/:id', (r, p) => { me.vendor(r); const d = db(); d.saved = d.saved.filter((s) => s.id !== p.id); return { id: p.id, deleted: true }; }],

    /* ---------------- platform administrators ---------------- */
    ['GET', '/admin/modules', () => {
      const d = db();
      const kitchens = (getState().vendors || []).length;
      return { kitchens, modules: MODULES.map((m) => ({ key: m.key, label: m.label, description: m.description, requires: [], default_on: m.default_on, available: !d.unavailable.includes(m.key), kitchens_using: (getState().vendors || []).filter((v) => resolve(v.id)[m.key].active).length, kitchens_restricted: Object.values(d.kitchens).filter((k) => k.restricted.includes(m.key)).length })) };
    }],
    ['PUT', '/admin/modules/:key', (r, p) => { const d = db(); d.unavailable = d.unavailable.filter((k) => k !== p.key); if (r.body.available === false) d.unavailable.push(p.key); return { ok: true }; }],
    ['GET', '/admin/modules/vendors/:id', (r, p) => { const vendor = findVendor(p.id) || fail(404, 'Vendor not found.'); return { vendor: { id: vendor.id, name: vendor.name }, ...listFor(vendor.id), restricted: kitchen(vendor.id).restricted, history: kitchen(vendor.id).history }; }],
    ['PUT', '/admin/modules/vendors/:id/:key', (r, p) => { const k = kitchen(p.id); k.restricted = k.restricted.filter((x) => x !== p.key); if (r.body.allowed === false) k.restricted.push(p.key); k.history.unshift({ key: p.key, action: r.body.allowed ? 'allowed' : 'restricted', at: nowIso(), by: { name: 'Demo admin' } }); return { ok: true }; }],
  ];
}
