/**
 * In-browser demo backend.
 *
 * Answers the website's `/api/v1/*` requests from demo data (see `seed.js`)
 * following API_CONTRACT.md, so every screen can be used without a real
 * backend. State lives in localStorage and survives reloads until reset.
 *
 * Endpoints without demo data answer 501 with a readable message, which the
 * screens show like any other API error.
 *
 * @module demo/server
 */

import { DEMO_IDS, DEMO_OTP, createSeed } from './seed';
import { ALL_SELLER_TYPES, HOME_SERVICES, SERVICES, VENDOR_TYPES, isShopType, serviceOfType, vendorTypeLabel } from '../data/vendorTypes';
import { groceryItemFields, quantityLabel, unitPrice } from './units';
import { kitchenOpsRoutes } from './kitchenOps';
import { identityAndHostRoutes } from './hosts';
import { ensureModuleData, moduleRoutes } from './modules';
import { HttpError } from './serviceMenus/errors';
import { MODELS as SVC_MODELS, parseServiceConfig, parseDiscount } from './serviceMenus/config';
import { fromPrice, priceBooking, priceLabel, activeDiscount, discountedFromPrice, rwandaToday } from './serviceMenus/pricing';
import { equivalents, amountEquivalents, publicCurrencies, parseCurrencies } from './serviceMenus/currencies';
import { CATEGORIES as SVC_DEFAULT_CATEGORIES, TEMPLATES as SVC_DEFAULT_TEMPLATES, FORM_WORDS_DEFAULT as SVC_FORM_WORDS_DEFAULT, formWordsFor as svcFormWordsFor } from './serviceMenus/catalogue';
import { bigEventDeliveryRoutes, priceBigEventDelivery, pendingDelivery, agreementFor, useAgreement } from './bigEventDelivery';

const STATE_KEY = 'ofk_demo_state';
const TOKENS = {
  customer: 'demo-token-customer',
  vendor: 'demo-token-vendor',
  driver: 'demo-token-driver',
  admin: 'demo-token-admin',
};
const COMMISSION_PERCENT = 10;
const DRIVER_SHARE_PERCENT = 80;
const NEAR_RADIUS_KM = 5;
const KIGALI = { lat: -1.9441, lng: 30.0619 };

/* --------------------------------- state --------------------------------- */

let state = null;
// Which account each role token belongs to (the demo signs into seed accounts).
let sessions = null;

function load() {
  if (state) return;
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (saved?.state?.version === 3) {
      state = saved.state;
      sessions = saved.sessions || {};
      return;
    }
  } catch {
    /* corrupt or unavailable storage: start fresh */
  }
  state = createSeed();
  sessions = {};
}

function save() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({ state, sessions }));
  } catch {
    /* storage full or unavailable: the demo keeps working in memory */
  }
}

/** Throws the demo world away; the next request starts from the seed. */
export function resetDemoState() {
  state = null;
  sessions = null;
  try {
    localStorage.removeItem(STATE_KEY);
  } catch {
    /* ignore */
  }
}

const nextId = (prefix) => `${prefix}-${(state.nextId += 1)}`;
const nowIso = () => new Date().toISOString();

/* -------------------------------- helpers -------------------------------- */


const fail = (status, message, code, details) => {
  throw new HttpError(status, message, code, details);
};

const toRad = (deg) => (deg * Math.PI) / 180;
function distanceKm(a, b) {
  if (a?.lat == null || b?.lat == null) return null;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  // Roads are longer than the straight line.
  return Number((6371 * 2 * Math.asin(Math.sqrt(h)) * 1.3).toFixed(1));
}

const coordsOf = (query) => {
  const lat = Number(query.get('lat'));
  const lng = Number(query.get('lng'));
  return query.get('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

const vendorPoint = (vendor) => ({ lat: vendor.latitude, lng: vendor.longitude });

/** A fee from distance ranges ({from_km, to_km, fee_rwf}), or null when none fits. */
const feeFromRanges = (ranges, km) => {
  if (!ranges?.length) return null;
  const range = ranges.find((r) => km >= r.from_km && (r.to_km == null || km < r.to_km)) || ranges[ranges.length - 1];
  return range.fee_rwf;
};

// The admin's fee ranges when set, otherwise the standard formula
// (500 RWF + 200 RWF per km, at least 800 RWF).
const DEMO_PER_METER = { enabled: false, base_fee_rwf: 500, per_meter_rwf: 0.3, min_fee_rwf: 500, max_fee_rwf: null, route_deviation_alert_percent: 50 };
const perMeterOf = () => state.settings.per_meter || DEMO_PER_METER;
const perMeterFee = (km) => {
  const pm = perMeterOf();
  const fee = Math.max(pm.min_fee_rwf, Math.round(pm.base_fee_rwf + Math.round((km ?? 3) * 1000) * pm.per_meter_rwf));
  return pm.max_fee_rwf == null ? fee : Math.min(pm.max_fee_rwf, fee);
};
const feeMode = () => (perMeterOf().enabled ? "per_meter" : state.settings.delivery_fee_ranges.length ? "ranges" : "formula");
const deliveryFeeSettings = () => ({
  mode: feeMode(),
  ranges: state.settings.delivery_fee_ranges,
  per_meter: perMeterOf(),
  per_meter_saved: Boolean(state.settings.per_meter),
  min_fee_rwf: 500,
  updated_at: state.settings.delivery_fee_ranges.length || state.settings.per_meter ? state.settings.updated_at : null,
});
const feeForKm = (km) =>
  (perMeterOf().enabled ? perMeterFee(km) : null) ??
  feeFromRanges(state.settings.delivery_fee_ranges, km ?? 3) ??
  Math.max(800, Math.round((500 + 200 * (km ?? 3)) / 100) * 100);

/** The next opening time from a weekly schedule (browser local time stands in for Kigali). */
function demoNextOpening(hours = []) {
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const kigaliTime = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const today = kigaliTime.getUTCDay();
  const nowMinutes = kigaliTime.getUTCHours() * 60 + kigaliTime.getUTCMinutes();
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = DAYS[(today + offset) % 7];
    const slot = hours.find((h) => h.day === day && !h.is_closed && /^\d{1,2}:\d{2}$/.test(h.open_time || ''));
    if (!slot) continue;
    const [hh, mm] = slot.open_time.split(':').map(Number);
    if (offset > 0 || hh * 60 + mm > nowMinutes) return { day, time: slot.open_time, day_offset: offset };
  }
  return null;
}

function paginate(list, query, defaultLimit = 20) {
  const page = Math.max(1, Number(query.get('page')) || 1);
  const limit = Math.max(1, Number(query.get('limit')) || defaultLimit);
  return { page, limit, total: list.length, slice: list.slice((page - 1) * limit, page * limit) };
}

const matches = (text, q) => String(text || '').toLowerCase().includes(q);

const categoryName = (id) => state.categories.find((c) => c.id === id)?.name || 'Menu';
const findVendor = (id) => state.vendors.find((v) => v.id === id);
const findCustomer = (id) => state.customers.find((c) => c.id === id);
const findDriver = (id) => state.drivers.find((d) => d.id === id);
const findItem = (id) => state.menuItems.find((m) => m.id === id);
const findOrder = (id) =>
  state.orders.find((o) => o.id === id || o.order_number === id) || fail(404, 'Order not found.');

const isToday = (iso) => new Date(iso).toDateString() === new Date().toDateString();

/* --------------------------- order life cycle ---------------------------- */

const STATUS_LABELS = {
  placed: 'Placed',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  assigned: 'Delivery worker assigned',
  picked_up: 'Picked up',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
const OPEN = ['placed', 'confirmed', 'preparing', 'ready', 'assigned', 'picked_up', 'out_for_delivery'];

function setStatus(order, status, note = '') {
  if (order.status === status) return;
  order.status = status;
  order.history.push({ status, at: nowIso(), note });
  if (status === 'assigned') order.assigned_at = nowIso();
  if (status === 'picked_up') order.picked_up_at = nowIso();
  if (status === 'ready') order.ready_at = nowIso();
  if (status === 'delivered') order.completed_at = nowIso();
  if (status === 'cancelled' && ['paid', 'partially_paid'].includes(order.payment_status)) {
    order.payment_status = 'refunded';
    const customer = findCustomer(order.customer_id);
    const why = `${note} ${order.cancel_reason}`.toLowerCase();
    state.refunds.unshift({
      id: nextId('rf'),
      order_id: order.id,
      amount_rwf: order.deposit ? order.deposit.amount_paid_rwf : order.total_rwf,
      status: 'pending',
      destination: { type: 'mobile_money', label: `MTN Mobile Money · ${customer?.phone_number || ''}`, phone: customer?.phone_number || '' },
      reason: note || order.cancel_reason || 'Order cancelled',
      cancelled_by: why.includes('kitchen') ? 'vendor' : why.includes('support') || why.includes('admin') ? 'admin' : 'customer',
      reference: '',
      failure_reason: '',
      created_at: nowIso(),
      completed_at: null,
    });
  }
  notify(`customer:${order.customer_id}`, 'order', `Order ${STATUS_LABELS[status].toLowerCase()}`,
    `${findVendor(order.vendor_id)?.name}: order ${order.order_number} is ${STATUS_LABELS[status].toLowerCase()}.`);
}

// Orders placed in the demo move on by themselves (kitchen, then a delivery
// worker) until a kitchen or delivery worker account acts on them.
const AUTO_STEPS = [
  [15, 'confirmed'],
  [35, 'preparing'],
  [70, 'ready'],
  [95, 'assigned'],
  [120, 'picked_up'],
  [140, 'out_for_delivery'],
  [200, 'delivered'],
];

function tick() {
  const now = Date.now();
  let changed = false;
  state.orders.forEach((order) => {
    if (!order.auto || !OPEN.includes(order.status)) return;
    const seconds = (now - new Date(order.created_at).getTime()) / 1000;
    for (const [after, status] of AUTO_STEPS) {
      if (seconds < after) break;
      if (order.fulfillment === 'pickup' && !['confirmed', 'preparing', 'ready'].includes(status)) continue;
      const step = AUTO_STEPS.findIndex(([, s]) => s === status);
      const current = AUTO_STEPS.findIndex(([, s]) => s === order.status);
      if (step > current) {
        if (status === 'assigned') order.driver_id = 'drv-2';
        setStatus(order, status);
        changed = true;
      }
    }
  });
  if (changed) save();
}

function notify(audience, type, title, body) {
  state.notifications.unshift({ id: nextId('n'), audience, type, title, body, read: false, created_at: nowIso() });
}

/* ------------------------------ projections ------------------------------ */

/** 'food' (a kitchen) or 'grocery' (a shop), from the seller's type. */
const serviceOfVendor = (vendor) => serviceOfType(vendor?.vendor_type);
/** `?service=` on lists and the cart: 'food' unless 'grocery' (anything else is refused). */
function serviceParam(query) {
  const raw = query?.get ? query.get('service') : null;
  if (!raw || raw === 'food') return 'food';
  if (raw === 'grocery') return 'grocery';
  return fail(400, 'service is invalid.', 'VALIDATION_ERROR', { service: 'expected one of: food, grocery' });
}

// Browse categories (mirror of backend config/browseCategories.js): a kitchen is
// in one by its main type OR an active department of that kind.
const BROWSE_CATEGORIES = [
  { code: 'restaurant', label: 'Restaurant', types: ['restaurant'], kinds: ['restaurant'] },
  { code: 'coffee', label: 'Coffee', types: ['cafe'], kinds: ['coffee'] },
  { code: 'bakery', label: 'Bakery', types: ['bakery'], kinds: ['bakery'] },
  { code: 'juice_bar', label: 'Juice bar', types: ['juice_drinks'], kinds: ['juice_bar'] },
  { code: 'bar', label: 'Bar', types: [], kinds: ['bar'] },
  { code: 'desserts', label: 'Desserts', types: [], kinds: ['desserts'] },
];
const browseOfType = (type) => BROWSE_CATEGORIES.find((c) => c.types.includes(type))?.code || null;
const browseOfKind = (kind) => BROWSE_CATEGORIES.find((c) => c.kinds.includes(kind))?.code || null;
const demoOfferings = (vendor) => [...new Set([
  browseOfType(vendor.vendor_type),
  ...(state.kitchenOps?.[vendor.id]?.departments || []).filter((d) => d.is_active !== false).map((d) => browseOfKind(d.category)),
].filter(Boolean))];
const browseParam = (query) => {
  const raw = (query.get('category') || '').trim().toLowerCase();
  if (!raw) return null;
  const code = BROWSE_CATEGORIES.some((c) => c.code === raw) ? raw : browseOfType(raw);
  return code || fail(400, `"${raw}" is not a kitchen category.`, 'VALIDATION_ERROR', { category: `expected one of: ${BROWSE_CATEGORIES.map((c) => c.code).join(', ')}` });
};

function publicVendor(vendor, from = null) {
  const point = vendorPoint(vendor);
  const km = from ? distanceKm(from, point) : null;
  return {
    id: vendor.id,
    name: vendor.name,
    vendor_type: vendor.vendor_type,
    vendor_type_label: vendorTypeLabel(vendor.vendor_type),
    service: serviceOfVendor(vendor),
    offerings: demoOfferings(vendor),
    matched_by_department: false,
    rating: vendor.rating,
    reviews_count: vendor.reviews_count,
    ...(km != null ? { distance_km: km, is_nearby: km <= NEAR_RADIUS_KM } : {}),
    estimated_prep_time: vendor.estimated_prep_time,
    delivery_available: true,
    is_open: vendor.is_open,
    banner_image_url: vendor.banner,
    avatar_url: vendor.avatar,
    neighborhood: vendor.neighborhood,
    description: vendor.description,
    categories: vendor.categories.map(categoryName),
    delivery_fee: feeForKm(km),
    minimum_order: 0,
    special: state.specials[vendor.id] || null,
    operating_hours: vendor.hours.length ? `Daily ${vendor.hours[0].open_time}–${vendor.hours[0].close_time}` : '',
    coordinates: point,
  };
}

/** A kitchen's public page: details, its services (departments) and the menu by category. */
function publicVendorDetail(vendorId) {
  const vendor = findVendor(vendorId);
  if (!vendor || vendor.status !== 'approved') fail(404, 'This kitchen is not on KitchenLink.');
  const departments = (state.kitchenOps?.[vendor.id]?.departments || []).filter((d) => d.is_active !== false);
  const off = new Set((state.kitchenOps?.[vendor.id]?.departments || []).filter((d) => d.is_active === false).map((d) => d.id));
  const items = state.menuItems.filter((item) => item.vendor_id === vendor.id && !off.has(item.department_id));
  const groups = [...new Set(items.map((item) => categoryName(item.category_id)))];
  return {
    ...publicVendor(vendor),
    location: { neighborhood: vendor.neighborhood, address: vendor.address, latitude: vendor.latitude, longitude: vendor.longitude },
    departments: departments.map((d) => ({ id: d.id, name: d.name, category: d.category, description: d.description || '' })),
    offerings: demoOfferings(vendor),
    menu_photos: state.kitchenOps?.[vendor.id]?.menuPhotos || [],
    menu_categories: groups,
    menu: groups.map((category) => ({ category, items: items.filter((item) => categoryName(item.category_id) === category).map(publicDish) })),
  };
}

const NEW_DISH_DAYS = 14;

/**
 * Mirrors the backend's "Popular dishes": highest popularity score first, and
 * the 4th place for a dish added in the last 14 days (available, with a photo)
 * unless it's listed already (then it's marked new where it is).
 */
function popularDishes(openVendors) {
  const fromOpen = (item) => openVendors.some((v) => v.id === item.vendor_id);
  const score = (item) => item.popularity_score ?? Number(Boolean(item.is_popular));
  const list = liveItems()
    .filter(fromOpen)
    .sort((a, b) => score(b) - score(a) || (b.orders_count ?? 0) - (a.orders_count ?? 0))
    .slice(0, 12)
    .map((item) => ({ ...publicDish(item), is_new: false }));
  const since = Date.now() - NEW_DISH_DAYS * 24 * 3600_000;
  const fresh = liveItems()
    .filter((item) => fromOpen(item) && item.image_url && item.created_at && new Date(item.created_at).getTime() >= since)
    .sort((a, b) => score(b) - score(a) || new Date(b.created_at) - new Date(a.created_at))[0];
  if (!fresh) return list;
  const listed = list.find((dish) => dish.id === fresh.id);
  if (listed) {
    listed.is_new = true;
    return list;
  }
  list.splice(Math.min(3, list.length), 0, { ...publicDish(fresh), is_new: true });
  return list.slice(0, 12);
}

function publicDish(item) {
  const vendor = findVendor(item.vendor_id);
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    price_rwf: item.price_rwf,
    image_url: item.image_url,
    category: categoryName(item.category_id),
    is_available: item.is_available,
    estimated_prep_time: item.preparation_time_minutes,
    is_preorder: item.is_preorder,
    preorder_cutoff: item.preorder_cutoff,
    popular: item.is_popular,
    is_popular: Boolean(item.is_popular),
    is_best_seller: Boolean(item.is_best_seller),
    is_kitchen_best_seller: Boolean(item.is_kitchen_best_seller),
    department_id: item.department_id || null,
    options: groupOptions(item.options),
    vendor: { id: vendor.id, name: vendor.name, vendor_type: vendor.vendor_type },
    rating: vendor.rating,
  };
}

function groupOptions(options = []) {
  const groups = new Map();
  options.forEach((option) => {
    const name = option.group_name || 'Options';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(option.name);
  });
  return [...groups.entries()].map(([name, choices]) => ({ name, choices }));
}

const visibleVendors = () => state.vendors.filter((v) => v.status === 'approved');
const liveItems = () =>
  state.menuItems.filter((item) => findVendor(item.vendor_id)?.status === 'approved');
const liveCategories = () => {
  const vendorsByCategory = new Map();
  liveItems().forEach((item) => {
    const vendor = findVendor(item.vendor_id);
    if (!item.is_available || item.deleted_at || !item.category_id || vendor?.is_open === false) return;
    if (!vendorsByCategory.has(item.category_id)) vendorsByCategory.set(item.category_id, new Set());
    vendorsByCategory.get(item.category_id).add(item.vendor_id);
  });
  return state.categories
    .filter((category) => category.is_active && vendorsByCategory.has(category.id))
    .map((category) => ({
      ...category,
      vendor_count: vendorsByCategory.get(category.id).size,
    }));
};

function filterVendors(list, query) {
  const category = query.get('category_id');
  const browse = browseParam(query);
  const types = (query.get('vendor_type') || '').split(',').filter(Boolean);
  // One service per list: kitchens unless ?service=grocery.
  const service = query.get('service') === 'shop' ? 'shop' : query.get('service') ? serviceParam(query) : types.length ? serviceOfType(types[0]) : 'food';
  return list.filter(
    // ?service=shop: Marketplace shops; Groceries lists grocery shops only.
    (v) => (service === 'shop' ? isShopType(v.vendor_type) : serviceOfVendor(v) === service && (types.length || !isShopType(v.vendor_type))) && (!category || v.categories.includes(category)) && (!types.length || types.includes(v.vendor_type)),
  ).filter((v) => !browse || demoOfferings(v).includes(browse));
}

function sortVendors(list, query, from) {
  const sort = query.get('sort') || 'distance';
  return [...list].sort((a, b) => {
    if (sort === 'rating' || !from) return b.rating - a.rating;
    return distanceKm(from, vendorPoint(a)) - distanceKm(from, vendorPoint(b));
  });
}

const deliveryStatusOf = (order) => {
  if (order.status === 'cancelled') return 'cancelled';
  if (['placed', 'confirmed', 'preparing'].includes(order.status)) return 'pending';
  if (order.status === 'ready') return order.driver_id ? 'assigned_to_driver' : 'ready_for_pickup';
  if (order.status === 'assigned') return 'assigned_to_driver';
  return order.status;
};

function customerOrder(order) {
  const vendor = findVendor(order.vendor_id);
  const driver = order.driver_id ? findDriver(order.driver_id) : null;
  const done = ['delivered', 'cancelled'].includes(order.status);
  const methodLabel = { mobile_money: 'Mobile Money', card: 'Cards', ekash: 'eKash', wallet: 'Wallet' }[order.payment_method];
  return {
    id: order.id,
    order_number: order.order_number,
    created_at: order.created_at,
    status: order.status,
    order_type: order.order_type,
    service: order.service || 'food',
    order_type_label: order.order_type === 'immediate' ? 'Immediate' : 'Scheduled',
    fulfillment: order.fulfillment,
    scheduled_for: order.scheduled_for,
    special_text: order.special_text,
    vendor: { id: vendor.id, name: vendor.name, vendor_type: vendor.vendor_type, neighborhood: vendor.neighborhood, phone: vendor.phone },
    items: order.items.map((i) => (i.item_type === 'product' ? { ...i, ...groceryItemFields(i) } : i)),
    my_review: order.status === 'delivered' ? order.my_review || null : null,
    subtotal_rwf: order.subtotal_rwf,
    delivery_fee_rwf: order.delivery_fee_rwf,
    total_rwf: order.total_rwf,
    payment_method: order.payment_method,
    payment_method_label: methodLabel,
    payment_status: order.payment_status,
    payment: { method: order.payment_method, method_label: methodLabel, status: order.payment_status, reference: `PAY-${order.order_number}` },
    delivery_location: order.delivery_location || {},
    delivery: order.fulfillment === 'delivery'
      ? {
          status: deliveryStatusOf(order),
          otp_required: true,
          otp_verified: order.status === 'delivered',
          code_issued: order.status !== 'delivered' && Boolean(order.delivery_code),
          // Groceries: no email; the code is shown on the order page.
          code: order.service === 'grocery' && order.status !== 'delivered' ? order.delivery_code || null : null,
          code_sent_via: order.service === 'grocery' ? 'in_app' : 'email',
          code_sent_to: order.service === 'grocery' ? '' : 'de•••@example.com',
          can_resend_code: order.status !== 'delivered',
        }
      : {},
    rider: driver ? { name: driver.name, phone: driver.phone } : null,
    eta_minutes: done ? null : order.fulfillment === 'pickup' ? 20 : 35,
    pickup: ['pickup', 'vendor_delivery'].includes(order.fulfillment)
      ? {
          address: vendor.address,
          neighborhood: vendor.neighborhood,
          latitude: vendor.latitude,
          longitude: vendor.longitude,
          vendor_phone: vendor.phone,
          code: order.pickup_code,
          ready_for_collection: order.status === 'ready',
          collected_at: order.status === 'delivered' ? order.completed_at || order.created_at : null,
        }
      : null,
    cancel_reason: order.cancel_reason,
    refund: refundView(state.refunds.find((r) => r.order_id === order.id)),
    event: order.event || null,
    deposit: depositView(order),
  };
}

const REFUND_LABELS = { pending: 'On its way', completed: 'Refunded', failed: 'Refund failed' };

function refundView(refund) {
  if (!refund) return null;
  return {
    id: refund.id,
    amount_rwf: refundAmount(refund),
    status: refund.status,
    status_label: REFUND_LABELS[refund.status] || refund.status,
    destination: refund.destination,
    reference: refund.reference,
    failure_reason: refund.failure_reason,
    completed_at: refund.completed_at,
    can_change_destination: refund.status !== 'completed',
    expected_within_hours: 24,
  };
}

const refundAmount = (refund) =>
  refund.amount_rwf || state.orders.find((o) => o.id === refund.order_id)?.total_rwf || 0;

/** Big events: deposit now, balance a day before the event. */
function depositView(order) {
  const d = order.deposit;
  if (!d) return null;
  const paid = Boolean(d.balance_paid_at);
  const due = new Date(d.balance_due_at).getTime();
  return {
    deposit_rwf: d.deposit_rwf,
    balance_rwf: d.balance_rwf,
    amount_paid_rwf: d.amount_paid_rwf,
    balance_due_at: d.balance_due_at,
    balance_paid_at: d.balance_paid_at,
    balance_unpaid: !paid,
    can_pay_balance: !paid && order.status !== 'cancelled',
    overdue: !paid && Date.now() > due,
  };
}

const VENDOR_STATUS = {
  placed: 'new',
  confirmed: 'accepted',
  preparing: 'preparing',
  ready: 'ready',
  assigned: 'ready',
  picked_up: 'completed',
  out_for_delivery: 'completed',
  delivered: 'completed',
  cancelled: 'cancelled',
};
const VENDOR_NEXT = { new: ['accepted', 'cancelled'], accepted: ['preparing', 'cancelled'], preparing: ['ready'] };

function moneySplit(order) {
  // An admin may set this order's commission (PUT /admin/orders/:id/commission).
  const percent = order.commission_override?.percent ?? COMMISSION_PERCENT;
  const commission = Math.round((order.subtotal_rwf * percent) / 100);
  return { commission, payout: order.subtotal_rwf - commission, percent };
}

function vendorOrder(order) {
  const customer = findCustomer(order.customer_id);
  const status = VENDOR_STATUS[order.status];
  const { commission, payout } = moneySplit(order);
  return {
    id: order.id,
    order_number: order.order_number,
    status,
    created_at: order.created_at,
    fulfillment: order.fulfillment,
    can_confirm_pickup: ['pickup', 'vendor_delivery'].includes(order.fulfillment) && order.status === 'ready',
    pickup_attempts_left: 5,
    collected_at: ['pickup', 'vendor_delivery'].includes(order.fulfillment) && order.status === 'delivered' ? order.completed_at : null,
    customer: { name: customer?.name || 'Customer', phone_number: customer?.phone_number || '' },
    delivery_location: order.delivery_location || {},
    items: order.items.map((item) => ({ ...item, options: [] })),
    subtotal_rwf: order.subtotal_rwf,
    delivery_fee_rwf: order.delivery_fee_rwf,
    total_amount_rwf: order.total_rwf,
    commission_percent: COMMISSION_PERCENT,
    commission_rwf: commission,
    vendor_payout_rwf: payout,
    settlement_status: order.status === 'delivered' ? 'settled' : 'unpaid',
    order_type: order.order_type,
    order_type_label: order.order_type === 'immediate' ? 'Immediate' : 'Scheduled',
    scheduled_for: order.scheduled_for,
    special_text: order.special_text,
    payment_status: order.payment_status,
    payment_method: order.payment_method,
    cancel_reason: order.cancel_reason,
    eta_minutes: OPEN.includes(order.status) ? 25 : null,
    allowed_next_statuses: VENDOR_NEXT[status] || [],
    event: order.event || null,
    deposit: depositView(order),
  };
}

const DELIVERY_LABELS = {
  ready_for_pickup: 'Ready for pickup',
  assigned_to_driver: 'Assigned to you',
  picked_up: 'Picked up',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  pending: 'Kitchen preparing',
};
const DRIVER_NEXT = { assigned_to_driver: ['picked_up'], picked_up: ['out_for_delivery'] };

function delivery(order, driverPoint = null) {
  const vendor = findVendor(order.vendor_id);
  const customer = findCustomer(order.customer_id);
  const status = deliveryStatusOf(order);
  const drop = order.delivery_location || {};
  const routeKm = distanceKm(vendorPoint(vendor), { lat: drop.latitude, lng: drop.longitude });
  const earnings = Math.round((order.delivery_fee_rwf * DRIVER_SHARE_PERCENT) / 100);
  const history = order.history.map((entry) => ({ ...entry, label: STATUS_LABELS[entry.status] || entry.status }));
  return {
    id: `del-${order.id}`,
    order_id: order.id,
    order_number: order.order_number,
    status,
    status_label: DELIVERY_LABELS[status] || status,
    allowed_next_statuses: DRIVER_NEXT[status] || [],
    vendor: {
      id: vendor.id,
      name: vendor.name,
      phone: vendor.phone,
      address: vendor.address,
      neighborhood: vendor.neighborhood,
      latitude: vendor.latitude,
      longitude: vendor.longitude,
    },
    customer: { id: customer?.id, name: customer?.name || 'Customer', phone_number: customer?.phone_number || '' },
    pickup_location: { address: vendor.address, neighborhood: vendor.neighborhood, latitude: vendor.latitude, longitude: vendor.longitude },
    delivery_location: drop,
    route_distance_km: routeKm,
    distance_from_driver_km: driverPoint ? distanceKm(driverPoint, vendorPoint(vendor)) : null,
    delivery_fee_rwf: order.delivery_fee_rwf,
    promised_earnings_rwf: earnings,
    paid_earnings_rwf: order.status === 'delivered' ? earnings : null,
    payment_method: order.payment_method,
    otp_required: true,
    dev_otp: order.delivery_code,
    kitchen_ready: !['placed', 'confirmed', 'preparing'].includes(order.status),
    ready_at: order.ready_at || null,
    pickup_grace_minutes: 15,
    pickup_due_at: order.ready_at ? new Date(new Date(order.ready_at).getTime() + 15 * 60_000).toISOString() : null,
    assigned_at: order.assigned_at || null,
    picked_up_at: order.picked_up_at || null,
    delivered_at: order.status === 'delivered' ? order.completed_at || order.created_at : null,
    completed_at: order.status === 'delivered' ? order.completed_at || order.created_at : null,
    created_at: order.created_at,
    items: order.items.map((item) => ({ ...item, options: [] })),
    status_history: history,
    order_progress: { status: order.status, label: STATUS_LABELS[order.status], history },
  };
}

function adminOrder(order) {
  const vendor = findVendor(order.vendor_id);
  const customer = findCustomer(order.customer_id);
  const driver = order.driver_id ? findDriver(order.driver_id) : null;
  return {
    id: order.id,
    order_number: order.order_number,
    created_at: order.created_at,
    status: order.status,
    status_label: STATUS_LABELS[order.status],
    fulfillment: order.fulfillment,
    fulfillment_label: order.fulfillment === 'pickup' ? 'Customer pickup' : 'Delivery',
    order_type: order.order_type,
    scheduled_for: order.scheduled_for,
    special_text: order.special_text,
    vendor: { id: vendor.id, name: vendor.name },
    customer: { id: customer?.id, name: customer?.name || 'Customer', phone_number: customer?.phone_number },
    driver: driver ? { id: driver.id, name: driver.name, phone: driver.phone } : null,
    payment_method: order.payment_method,
    payment_status: order.payment_status,
    subtotal_rwf: order.subtotal_rwf,
    delivery_fee_rwf: order.delivery_fee_rwf,
    total_amount_rwf: order.total_rwf,
    commission_percent: moneySplit(order).percent,
    commission_rwf: moneySplit(order).commission,
    vendor_payout_rwf: moneySplit(order).payout,
    commission_override: order.commission_override || null,
    settlement_status: order.status === 'delivered' ? 'settled' : order.status === 'cancelled' ? 'refunded' : 'unpaid',
    items: order.items.map((item) => ({ ...item, subtotal_rwf: item.price_rwf * item.quantity })),
    status_history: order.history.map((entry) => ({ label: STATUS_LABELS[entry.status], at: entry.at, note: entry.note || '' })),
    pickup: order.fulfillment === 'pickup'
      ? { code_sent_at: order.created_at, wrong_attempts: 0, max_attempts: 5, locked: false, collected_at: order.status === 'delivered' ? order.completed_at || order.created_at : null }
      : null,
  };
}

/* --------------------------------- auth ---------------------------------- */

function bearer(request) {
  const header = request.headers.Authorization || request.headers.authorization || '';
  return header.replace(/^Bearer\s+/i, '');
}

function signedIn(request, role) {
  const token = bearer(request);
  if (token !== TOKENS[role]) fail(401, 'Please sign in again.');
  return sessions[role] || DEMO_IDS[role];
}

const me = {
  customer: (request) => findCustomer(signedIn(request, 'customer')) || fail(401, 'Please sign in again.'),
  vendor: (request) => findVendor(signedIn(request, 'vendor')) || fail(401, 'Please sign in again.'),
  driver: (request) => findDriver(signedIn(request, 'driver')) || fail(401, 'Please sign in again.'),
};

/** "  UWASE  aline" and "Aline Uwase" are the same name (case, spacing, accents, word order). */
const nameKey = (value) =>
  String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');

/**
 * Same rule as the backend: a kitchen owner or delivery worker signing in as a
 * customer must give the name they registered with. Returns that name (null
 * for an ordinary phone); the error never reveals it.
 */
function linkedName(phone, name) {
  const accounts = [
    ...state.vendors.filter((v) => v.phone === phone).map((v) => ({ role: 'kitchen', name: v.owner_name || v.name })),
    ...state.drivers.filter((d) => d.phone === phone).map((d) => ({ role: 'delivery worker', name: d.name })),
  ].filter((a) => a.name);
  if (!accounts.length) return null;
  const roles = accounts.map((a) => a.role).join(' and ');
  if (!nameKey(name)) fail(400, `This phone number is registered as a ${roles} on KitchenLink. Enter the full name you registered with.`, 'NAME_REQUIRED');
  if (accounts.some((a) => nameKey(a.name) !== nameKey(name))) {
    fail(400, `This phone number is registered as a ${roles} on KitchenLink. Enter the same full name you used when you registered as a ${roles}.`, 'NAME_DOES_NOT_MATCH');
  }
  return accounts[0].name;
}

function checkOtp(code) {
  if (String(code).trim() !== DEMO_OTP) fail(400, `Wrong code. In demo mode the code is ${DEMO_OTP}.`, 'OTP_INVALID');
}

function demoIdentifierKey(value) {
  const identifier = String(value || '').trim();
  return identifier.includes('@')
    ? identifier.toLowerCase()
    : identifier.replace(/\D/g, '').slice(-9);
}

function demoLoginAccounts(identifier) {
  const key = demoIdentifierKey(identifier);
  const matches = (value) => value && demoIdentifierKey(value) === key;
  return [
    ...state.customers.filter((customer) => matches(customer.phone_number) || matches(customer.email))
      .map((account) => ({ role: 'customer', account })),
    ...state.vendors.filter((vendor) => matches(vendor.phone) || matches(vendor.email))
      .map((account) => ({ role: 'vendor', account })),
    ...state.drivers.filter((driver) => matches(driver.phone) || matches(driver.email))
      .map((account) => ({ role: 'driver', account })),
  ];
}

function sendDemoUnifiedOtp(request) {
  const identifier = String(request.body.identifier || '').trim();
  const identifierKey = demoIdentifierKey(identifier);
  const adminAccount = state.team.find((admin) => (
    admin.status !== 'deleted'
    && (demoIdentifierKey(admin.phone) === identifierKey || demoIdentifierKey(admin.email) === identifierKey)
  ));
  if (adminAccount) {
    return {
      role: 'admin',
      requires_password: true,
      identifier,
      identifier_type: identifier.includes('@') ? 'email' : 'phone',
    };
  }

  const accounts = demoLoginAccounts(identifier);
  if (!accounts.length) fail(404, 'No customer, vendor or delivery worker account was found for this phone number or email address.', 'ACCOUNT_NOT_FOUND');
  const roles = [...new Set(accounts.map((account) => account.role))];
  if (roles.length > 1 && !request.body.role) {
    return { requires_role_selection: true, roles, identifier };
  }
  const role = request.body.role || roles[0];
  if (!roles.includes(role)) fail(404, 'That account type is not associated with this phone number or email address.', 'ACCOUNT_ROLE_NOT_FOUND');
  return {
    role,
    requires_role_selection: false,
    identifier,
    identifier_type: identifier.includes('@') ? 'email' : 'phone',
    ...(identifier.includes('@') ? {} : { dev_otp: DEMO_OTP }),
    expires_in_seconds: 300,
    resend_after_seconds: 30,
  };
}

function verifyDemoUnifiedOtp(request) {
  const identifier = String(request.body.identifier || '').trim();
  const identifierKey = demoIdentifierKey(identifier);
  if (state.team.some((admin) => (
    admin.status !== 'deleted'
    && (demoIdentifierKey(admin.phone) === identifierKey || demoIdentifierKey(admin.email) === identifierKey)
  ))) {
    fail(400, 'Administrator accounts sign in with their password.', 'PASSWORD_REQUIRED');
  }
  checkOtp(request.body.code);
  const accounts = demoLoginAccounts(identifier);
  const match = accounts.find((account) => account.role === request.body.role);
  if (!match) fail(404, 'That account type is not associated with this phone number or email address.', 'ACCOUNT_ROLE_NOT_FOUND');
  const { role, account } = match;
  sessions[role] = account.id;
  if (role === 'customer') return { role, token: TOKENS.customer, customer: account };
  if (role === 'vendor') return { role, token: TOKENS.vendor, vendor: vendorAccount(account) };
  return { role, token: TOKENS.driver, driver: driverAccount(account) };
}

function vendorAccount(vendor) {
  const withdrawn = withdrawnBy(`vendor:${vendor.id}`);
  const totals = vendorTotals(vendor);
  return {
    id: vendor.id,
    name: vendor.name,
    vendor_type: vendor.vendor_type,
    vendor_type_label: vendorTypeLabel(vendor.vendor_type),
    vendor_type_request: vendor.vendor_type_request || null,
    owner_name: vendor.owner_name,
    phone: vendor.phone,
    email: vendor.email || '',
    location: {
      address: vendor.address,
      neighborhood: vendor.neighborhood,
      latitude: vendor.latitude,
      longitude: vendor.longitude,
      updated_at: nowIso(),
      accuracy_m: 12,
    },
    description: vendor.description,
    profile_image_url: vendor.avatar,
    banner_image_url: vendor.banner,
    rating: vendor.rating,
    is_open: vendor.is_open,
    is_live: vendor.is_open,
    operating_hours: vendor.hours,
    food_categories: vendor.categories.map(categoryName),
    food_category_ids: vendor.categories,
    verification_status: vendor.status,
    payment_information: { method: 'mobile_money', phone: vendor.phone, account_name: vendor.owner_name },
    commission_percent: COMMISSION_PERCENT,
    created_at: vendor.created_at,
    available_balance_rwf: totals.net - withdrawn,
    total_sales_rwf: totals.sales,
  };
}

function driverAccount(driver) {
  const active = state.orders.filter((o) => o.driver_id === driver.id && ['assigned', 'picked_up', 'out_for_delivery'].includes(o.status));
  return {
    id: driver.id,
    name: driver.name,
    phone: driver.phone,
    email: driver.email || '',
    profile_image_url: '',
    vehicle_type: driver.vehicle_type,
    plate_number: driver.plate_number,
    rating: driver.rating,
    is_online: driver.is_online,
    is_available: driver.is_online && active.length < 3,
    status: driver.is_online ? (active.length ? 'busy' : 'available') : 'offline',
    active_deliveries_count: active.length,
    max_active_deliveries: 3,
    completed_deliveries: driver.completed_deliveries,
    total_earnings_rwf: driver.total_earnings_rwf,
    available_balance_rwf: driver.total_earnings_rwf - withdrawnBy(`driver:${driver.id}`),
    verification_status: driver.verification_status,
    current_location: { latitude: driver.latitude, longitude: driver.longitude, updated_at: nowIso() },
    created_at: driver.created_at,
  };
}


/* -------------------------------- money ---------------------------------- */

const withdrawnBy = (owner) =>
  state.withdrawals.filter((w) => w.owner === owner && w.status !== 'failed').reduce((sum, w) => sum + w.amount_rwf, 0);

function vendorTotals(vendor) {
  const delivered = state.orders.filter((o) => o.vendor_id === vendor.id && o.status === 'delivered');
  const sales = vendor.total_sales_rwf + delivered.reduce((sum, o) => sum + o.subtotal_rwf, 0);
  return { sales, net: Math.round((sales * (100 - COMMISSION_PERCENT)) / 100) };
}

function withdraw(owner, body, available) {
  const amount = Number(body.amount_rwf);
  if (!amount || amount < 1000) fail(400, 'The smallest withdrawal is 1,000 RWF.');
  if (amount > available) fail(400, 'That is more than your available balance.');
  const withdrawal = {
    id: nextId('wd'),
    owner,
    amount_rwf: amount,
    method: body.bank_name ? 'bank' : 'mobile_money',
    method_label: body.bank_name ? 'Bank transfer' : body.method || 'MTN Mobile Money',
    bank_name: body.bank_name || '',
    account_number: body.account_number || body.phone || '',
    status: 'processing',
    reference: `WD-${state.nextId}`,
    created_at: nowIso(),
  };
  state.withdrawals.unshift(withdrawal);
  return { withdrawal };
}

/* ------------------------------ chats/support ---------------------------- */

const visibleMessages = (chat) => chat.messages.filter((m) => new Date(m.created_at).getTime() <= Date.now());

function conversationFor(chat, side) {
  const messages = visibleMessages(chat);
  const last = messages.at(-1);
  const other = side === 'customer' ? findVendor(chat.vendor_id) : findCustomer(chat.customer_id);
  const unread = side === 'customer' ? !chat.read_by_customer : !chat.read_by_vendor;
  return {
    id: chat.id,
    with: {
      id: other?.id,
      name: other?.name || 'Customer',
      avatar_url: side === 'customer' ? other?.avatar : '',
      vendor_type: side === 'customer' ? other?.vendor_type : undefined,
    },
    last_message_preview: last?.body || '',
    last_message_at: last?.created_at || null,
    last_message_mine: last?.from === side,
    unread_count: unread && last && last.from !== side ? 1 : 0,
  };
}

function chatMessages(chat, side, query) {
  let messages = visibleMessages(chat);
  const after = query.get('after');
  const before = query.get('before');
  if (after) messages = messages.filter((m) => m.created_at > after);
  if (before) messages = messages.filter((m) => m.created_at < before);
  return { conversation: conversationFor(chat, side), messages: messages.map((m) => ({ id: m.id, body: m.body, created_at: m.created_at, mine: m.from === side })) };
}

function chatRoutes(side) {
  const prefix = side === 'customer' ? '/chats' : '/vendor/chats';
  const owns = (request, chat) =>
    side === 'customer' ? chat.customer_id === me.customer(request).id : chat.vendor_id === me.vendor(request).id;
  const mine = (request) => state.chats.filter((chat) => owns(request, chat));
  const get = (request, id) => mine(request).find((chat) => chat.id === id) || fail(404, 'Conversation not found.');
  return [
    ['GET', `${prefix}`, (r) => ({ conversations: mine(r).map((c) => conversationFor(c, side)).sort((a, b) => String(b.last_message_at).localeCompare(String(a.last_message_at))) })],
    ['GET', `${prefix}/unread-count`, (r) => ({ unread_count: mine(r).reduce((n, c) => n + conversationFor(c, side).unread_count, 0) })],
    ['GET', `${prefix}/:id`, (r, p) => chatMessages(get(r, p.id), side, r.query)],
    ['POST', `${prefix}/:id/read`, (r, p) => {
      get(r, p.id)[side === 'customer' ? 'read_by_customer' : 'read_by_vendor'] = true;
      return { ok: true };
    }],
    ['POST', `${prefix}/:id/messages`, (r, p) => {
      const chat = get(r, p.id);
      const body = String(r.body?.body || '').trim() || fail(400, 'Write a message first.');
      const message = { id: nextId('msg'), from: side, body, created_at: nowIso() };
      chat.messages.push(message);
      if (side === 'customer') {
        chat.read_by_vendor = false;
        // The kitchen answers a moment later (demo).
        chat.messages.push({ id: nextId('msg'), from: 'vendor', body: 'Thanks for your message! We’ll get back to you shortly. (demo reply)', created_at: new Date(Date.now() + 2500).toISOString() });
        chat.read_by_customer = false;
      } else {
        chat.read_by_customer = false;
      }
      return { message: { id: message.id, body, created_at: message.created_at, mine: true } };
    }],
  ];
}

function supportRoutes(role, prefix) {
  const owner = (request) => `${role}:${me[role](request).id}`;
  const view = (ticket) => {
    const messages = ticket.messages.filter((m) => new Date(m.at).getTime() <= Date.now());
    const last = messages.at(-1);
    return {
      id: ticket.id,
      reference: ticket.reference,
      subject: ticket.subject,
      category: ticket.category,
      status: ticket.status,
      status_label: ticket.status === 'open' ? 'Open' : 'Answered',
      last_message: last ? { from: last.from, body: last.body } : null,
      last_message_at: last?.at,
      unread: Boolean(last && last.from === 'support' && !ticket.read),
      messages,
    };
  };
  const mine = (request) => state.tickets.filter((t) => t.owner === owner(request));
  const get = (request, id) => {
    const ticket = mine(request).find((t) => t.id === id) || fail(404, 'Conversation not found.');
    ticket.read = true;
    return ticket;
  };
  const supportReply = () => ({ id: nextId('sm'), from: 'support', author_name: 'KitchenLink Support', body: 'Hi! Thanks for reaching out — a member of our team will reply here soon. (demo reply)', at: new Date(Date.now() + 3000).toISOString() });
  return [
    ['GET', prefix, (r) => ({ tickets: mine(r).map(view) })],
    ['GET', `${prefix}/unread-count`, (r) => ({ unread_count: mine(r).map(view).filter((t) => t.unread).length })],
    ['GET', `${prefix}/:id`, (r, p) => ({ ticket: view(get(r, p.id)) })],
    ['POST', prefix, (r) => {
      const message = String(r.body?.message || '').trim() || fail(400, 'Describe the problem first.');
      const ticket = {
        id: nextId('tk'),
        owner: owner(r),
        reference: `SUP-${state.nextId}`,
        subject: r.body.subject || 'Support request',
        category: r.body.category || 'other',
        status: 'open',
        read: true,
        messages: [{ id: nextId('sm'), from: 'you', author_name: 'You', body: message, at: nowIso() }, supportReply()],
      };
      state.tickets.unshift(ticket);
      return { ticket: view(ticket) };
    }],
    ['POST', `${prefix}/:id/messages`, (r, p) => {
      const ticket = get(r, p.id);
      ticket.messages.push({ id: nextId('sm'), from: 'you', author_name: 'You', body: String(r.body?.message || ''), at: nowIso() });
      return { ticket: view(ticket) };
    }],
  ];
}

function notificationRoutes(prefix, audience) {
  const mine = (request) => state.notifications.filter((n) => n.audience === audience(request));
  return [
    ['GET', prefix, (r) => {
      const list = mine(r).slice(0, Number(r.query.get('limit')) || 50);
      return { notifications: list, unread_count: mine(r).filter((n) => !n.read).length };
    }],
    ['POST', `${prefix}/read-all`, (r) => {
      mine(r).forEach((n) => { n.read = true; n.read_at = nowIso(); });
      return { ok: true };
    }],
    ['POST', `${prefix}/:id/read`, (r, p) => {
      const n = mine(r).find((entry) => entry.id === p.id);
      if (n) { n.read = true; n.read_at = nowIso(); }
      return { ok: true };
    }],
  ];
}

/* ------------------------------- customer -------------------------------- */

/** Which basket holds a line (a dish id or a product line id). */
const lineService = (customerId, key) => ((cartsFor('grocery')[customerId]?.items || []).some((l) => l.line_id === key || l.menu_item_id === key) ? 'grocery' : 'food');

/** The baskets of one service: the food cart (as always) or the grocery cart. */
const cartsFor = (service) => (service === 'grocery' ? (state.groceryCarts = state.groceryCarts || {}) : state.carts);
const basketCount = (customerId, service) => (cartsFor(service)[customerId]?.items || []).reduce((n, l) => n + (Number(l.quantity) || 0), 0);

function cartView(customerId, service = 'food') {
  ensureModuleData(state);
  const cart = cartsFor(service)[customerId] || { vendor_id: null, items: [] };
  const vendor = cart.vendor_id ? findVendor(cart.vendor_id) : null;
  // Store products share the cart (Product store module): their line id changes or removes them.
  const products = state.moduleData?.products || [];
  const productLines = cart.items.filter((line) => line.product_id).map((line) => {
    const product = products.find((x) => x.id === line.product_id);
    if (!product) return null;
    const variant = line.variant_id ? product.variants.find((v) => v.id === line.variant_id) : null;
    const price = variant ? variant.price_rwf : product.price_rwf;
    const left = !product.track_stock ? null : variant ? variant.stock : product.stock;
    return { id: line.line_id, item_type: 'product', menu_item_id: null, product_id: product.id, variant_id: variant?.id || null, variant_name: variant?.name || '', name: product.name, price_rwf: price, image_url: product.image_url, quantity: line.quantity, stock_left: left, vendor_id: product.vendor_id, vendor_name: vendor?.name, is_available: product.status === 'published' && (left === null || left >= line.quantity), ...groceryItemFields({ quantity: line.quantity, unit: product.unit, unit_amount: product.unit_amount, substitution: service === 'grocery' ? line.substitution || 'similar' : null }) };
  }).filter(Boolean);
  const items = cart.items
    .filter((line) => !line.product_id)
    .map((line) => ({ line, item: findItem(line.menu_item_id) }))
    .filter(({ item }) => item)
    .map(({ line, item }) => ({
      item_type: 'menu',
      menu_item_id: item.id,
      name: item.name,
      price_rwf: item.price_rwf,
      image_url: item.image_url,
      quantity: line.quantity,
      vendor_id: item.vendor_id,
      vendor_name: vendor?.name,
      is_available: item.is_available,
    }))
    .concat(productLines);
  return {
    service,
    services: ['food', 'grocery'].map((s) => ({ service: s, item_count: basketCount(customerId, s), vendor_id: cartsFor(s)[customerId]?.vendor_id || null, vendor_name: findVendor(cartsFor(s)[customerId]?.vendor_id)?.name || null })),
    vendor: vendor ? { id: vendor.id, name: vendor.name, vendor_type: vendor.vendor_type, service: serviceOfVendor(vendor), ordering: null } : null,
    items,
    subtotal_rwf: items.reduce((sum, item) => sum + item.price_rwf * item.quantity, 0),
    delivery_fee_rwf: vendor ? feeForKm(distanceKm(KIGALI, vendorPoint(vendor))) : 0,
  };
}

function setCartLines(customerId, lines, service = 'food') {
  const valid = lines.filter((line) => findItem(line.menu_item_id) && line.quantity > 0);
  // Store products stay in the same cart (one kitchen per cart).
  const productOf = (line) => (state.moduleData?.products || []).find((x) => x.id === line.product_id);
  const products = lines.filter((line) => line.product_id && productOf(line) && line.quantity > 0);
  const vendorId = valid.length ? findItem(valid[0].menu_item_id).vendor_id : products.length ? productOf(products[0]).vendor_id : null;
  cartsFor(service)[customerId] = {
    vendor_id: vendorId,
    items: valid
      .filter((line) => findItem(line.menu_item_id).vendor_id === vendorId)
      .map((line) => ({ menu_item_id: line.menu_item_id, quantity: Math.min(99, Number(line.quantity)) }))
      .concat(products.filter((line) => productOf(line).vendor_id === vendorId).map((line) => ({ ...line, quantity: Math.min(99, Number(line.quantity)) }))),
  };
  return cartView(customerId, service);
}

function wishlistView(customerId) {
  return {
    items: (state.wishlists[customerId] || [])
      .map((entry) => ({ entry, item: findItem(entry.menu_item_id) }))
      .filter(({ item }) => item)
      .map(({ entry, item }) => {
        const vendor = findVendor(item.vendor_id);
        return {
          menu_item_id: item.id,
          name: item.name,
          price_rwf: item.price_rwf,
          image_url: item.image_url,
          is_available: item.is_available,
          vendor_id: vendor.id,
          vendor_name: vendor.name,
          vendor_type: vendorTypeLabel(vendor.vendor_type),
          vendor_neighborhood: vendor.neighborhood,
          added_at: entry.added_at,
        };
      }),
  };
}

function createOrderFromCart(customer, body) {
  // One basket per service: `service` says which one to check out.
  const service = body.service === 'grocery' ? 'grocery' : 'food';
  const cart = cartView(customer.id, service);
  if (!cart.items.length) fail(400, 'Your basket is empty.');
  const vendor = findVendor(cart.vendor.id);
  if (!vendor.is_open) fail(400, `${vendor.name} is closed right now.`);
  const fulfillment = body.fulfillment === 'pickup' ? 'pickup' : 'delivery';
  const drop = body.delivery_location || {};
  const km = distanceKm(vendorPoint(vendor), { lat: drop.latitude ?? KIGALI.lat, lng: drop.longitude ?? KIGALI.lng });
  const fee = fulfillment === 'delivery' ? feeForKm(km) : 0;
  const seq = state.nextId + 1;
  const order = {
    id: nextId('ord'),
    order_number: `KL-${30000 + seq}`,
    created_at: nowIso(),
    status: 'placed',
    auto: true,
    customer_id: customer.id,
    vendor_id: vendor.id,
    driver_id: null,
    items: cart.items.map(({ id, item_type, menu_item_id, product_id, variant_id, variant_name, name, price_rwf, quantity, image_url, unit, unit_amount, substitution }) => ({ id: nextId('item'), cart_line: id, item_type: item_type || 'menu', menu_item_id, product_id: product_id || null, variant_id: variant_id || null, variant_name: variant_name || '', name: variant_name ? `${name} (${variant_name})` : name, price_rwf, quantity, image_url, subtotal_rwf: price_rwf * quantity, ...(item_type === 'product' ? { unit, unit_amount, substitution } : {}) })),
    // Products in it are packed by the store (the store part of the order).
    store_status: cart.items.some((i) => i.item_type === 'product') ? 'pending' : null,
    subtotal_rwf: cart.subtotal_rwf,
    delivery_fee_rwf: fee,
    total_rwf: cart.subtotal_rwf + fee,
    payment_method: body.payment_method || 'mobile_money',
    payment_status: 'paid',
    fulfillment,
    order_type: body.order_type || 'immediate',
    scheduled_for: body.scheduled_for || null,
    special_text: body.special_text || '',
    delivery_location: fulfillment === 'delivery'
      ? {
          address: drop.address || drop.street || 'Kigali',
          neighborhood: drop.neighborhood || drop.district || '',
          note: drop.note || drop.instructions || '',
          latitude: drop.latitude ?? KIGALI.lat,
          longitude: drop.longitude ?? KIGALI.lng,
        }
      : null,
    pickup_code: String(100000 + Math.floor(Math.random() * 900000)),
    delivery_code: String(100000 + Math.floor(Math.random() * 900000)),
    cancel_reason: '',
    history: [{ status: 'placed', at: nowIso() }],
    rejected_by: [],
  };
  // Store products leave the shelf with the order.
  for (const line of cart.items.filter((i) => i.item_type === 'product')) {
    const product = (state.moduleData?.products || []).find((x) => x.id === line.product_id);
    const target = product && (line.variant_id ? product.variants.find((v) => v.id === line.variant_id) : product);
    if (product?.track_stock && target) {
      target.stock = Math.max(0, target.stock - line.quantity);
      state.moduleData.movements = state.moduleData.movements || [];
      state.moduleData.movements.unshift({ id: nextId('mov'), product_id: product.id, delta: -line.quantity, reason: 'order', at: nowIso(), by: customer.name, note: '', order_number: `KL-${30000 + seq}`, variant_name: line.variant_name || '' });
    }
  }
  state.orders.unshift(order);
  order.service = service;
  cartsFor(service)[customer.id] = { vendor_id: null, items: [] };
  notify(`vendor:${vendor.id}`, 'new_order', 'New order', `${customer.name} placed an order (${order.order_number}).`);
  return customerOrder(order);
}

const KIGALI_PLACES = [
  ['Kimihurura', -1.9506, 30.0921], ['Remera', -1.9573, 30.1127], ['Kicukiro', -1.9706, 30.1044],
  ['Nyamirambo', -1.9789, 30.0446], ['Kiyovu', -1.9497, 30.0607], ['Kacyiru', -1.9367, 30.0874],
  ['Kimironko', -1.9349, 30.1263], ['Gikondo', -1.9772, 30.0731], ['Nyarugenge', -1.9460, 30.0580],
  ['Kibagabaga', -1.9290, 30.1110], ['Gisozi', -1.9180, 30.0640], ['Kanombe', -1.9700, 30.1400],
];

// Demo password accounts: the password stays in this browser's demo data only.
const demoPassword = (raw) => {
  const value = typeof raw === 'string' ? raw : '';
  if (value.length < 8 || value.length > 72) fail(400, 'Your password must be 8 to 72 characters.');
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) fail(400, 'Use letters and at least one number in your password.');
};
const demoRecoveryCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join('')).join('-');
};
const demoFindLogin = (raw) => {
  const value = String(raw || '').trim().toLowerCase().replace(/^@/, '');
  if (!value) return null;
  const digits = value.replace(/\D/g, '').slice(-9);
  return state.customers.find((c) => c.username === value || (digits.length === 9 && String(c.phone_number || '').replace(/\D/g, '').endsWith(digits)) || (c.email && c.email === value)) || null;
};
const demoCustomerView = (customer) => {
  const { demo_password: _p, demo_recovery: _r, ...rest } = customer;
  return rest;
};

const customerRoutes = [
  ['POST', '/auth/login/send-otp', sendDemoUnifiedOtp],
  ['POST', '/auth/login/verify-otp', verifyDemoUnifiedOtp],
  ['POST', '/auth/send-otp', (r) => {
    const identifier = String(r.body.identifier ?? r.body.phone_number ?? '').trim();
    const isEmail = identifier.includes('@');
    if (!isEmail) linkedName(identifier, r.body.name);
    return isEmail
      ? { identifier, identifier_type: 'email', channel: 'email', sent_to: identifier, expires_in_seconds: 300 }
      : { identifier, phone_number: identifier, identifier_type: 'phone', channel: 'sms', dev_otp: DEMO_OTP, expires_in_seconds: 300 };
  }],
  ['POST', '/auth/verify-otp', (r) => {
    checkOtp(r.body.code);
    const phone = String(r.body.identifier ?? r.body.phone_number ?? '');
    const registeredName = linkedName(phone, r.body.name);
    let customer = state.customers.find((c) => c.phone_number === phone);
    if (!customer && registeredName) {
      // A kitchen owner or delivery worker gets their own customer account.
      customer = { id: nextId('cus'), name: registeredName, phone_number: phone, email: '', status: 'active', created_at: nowIso() };
      state.customers.push(customer);
    } else if (!customer) {
      customer = state.customers.find((c) => c.id === DEMO_IDS.customer);
      customer.phone_number = phone || customer.phone_number;
      if (r.body.name) customer.name = r.body.name;
    }
    sessions.customer = customer.id;
    return { token: TOKENS.customer, customer };
  }],
  ['POST', '/auth/logout', () => ({ ok: true })],
  ['GET', '/auth/me', (r) => ({ customer: demoCustomerView(me.customer(r)) })],
  // Username + password sign-in, My Neighbour accounts and recovery (demo: kept in the browser).
  ['POST', '/auth/neighbour/register', (r) => {
    const b = r.body || {};
    const username = String(b.username || '').trim().toLowerCase();
    if (!String(b.name || '').trim()) fail(400, 'name is required.');
    if (!/^[a-z0-9_][a-z0-9_.]{2,19}$/.test(username)) fail(400, 'Usernames are 3 to 20 letters, numbers, _ or dots.');
    demoPassword(b.password);
    if (state.customers.some((c) => c.username === username)) fail(409, 'Someone already has this username. Choose another one.', 'USERNAME_TAKEN');
    const customer = { id: nextId('cus'), name: String(b.name).trim(), phone_number: null, email: '', username, home_app: 'neighbour', has_password: true, has_recovery_code: true, status: 'active', created_at: nowIso() };
    customer.demo_password = b.password;
    customer.demo_recovery = demoRecoveryCode();
    state.customers.push(customer);
    const services = String(Array.isArray(b.services) ? b.services.join(',') : b.services || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 5);
    nb().profiles[`customer:${customer.id}`] = { key: `customer:${customer.id}`, handle: `nme${customer.id.slice(-6)}`, display_name: customer.name, username, discoverable: true, show_online: true, services };
    sessions.customer = customer.id;
    return { token: TOKENS.customer, customer: demoCustomerView(customer), recovery_code: customer.demo_recovery };
  }],
  ['POST', '/auth/password-login', (r) => {
    const customer = demoFindLogin(r.body.identifier);
    if (!customer || !customer.demo_password || customer.demo_password !== r.body.password) fail(401, 'Wrong username, phone or password.', 'INVALID_CREDENTIALS');
    sessions.customer = customer.id;
    return { token: TOKENS.customer, customer: demoCustomerView(customer) };
  }],
  ['POST', '/auth/password-reset/send-code', (r) => {
    const customer = demoFindLogin(r.body.identifier);
    if (!customer) fail(404, 'No account uses this phone or email. Check it, or use your recovery code.', 'ACCOUNT_NOT_FOUND');
    return { identifier: r.body.identifier, channel: 'sms', dev_otp: DEMO_OTP, expires_in_seconds: 300 };
  }],
  ['POST', '/auth/password-reset', (r) => {
    checkOtp(r.body.code);
    const customer = demoFindLogin(r.body.identifier) || fail(404, 'No account uses this phone or email.');
    demoPassword(r.body.new_password);
    customer.demo_password = r.body.new_password;
    customer.has_password = true;
    const fresh = !customer.demo_recovery;
    if (fresh) customer.demo_recovery = demoRecoveryCode();
    customer.has_recovery_code = true;
    sessions.customer = customer.id;
    return { token: TOKENS.customer, customer: demoCustomerView(customer), ...(fresh ? { recovery_code: customer.demo_recovery } : {}) };
  }],
  ['POST', '/auth/recover', (r) => {
    const customer = demoFindLogin(r.body.identifier);
    const code = String(r.body.recovery_code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!customer || !customer.demo_recovery || customer.demo_recovery.replace(/-/g, '') !== code) fail(401, 'Wrong username or recovery code.', 'INVALID_RECOVERY_CODE');
    demoPassword(r.body.new_password);
    customer.demo_password = r.body.new_password;
    customer.demo_recovery = demoRecoveryCode();
    sessions.customer = customer.id;
    return { token: TOKENS.customer, customer: demoCustomerView(customer), recovery_code: customer.demo_recovery };
  }],
  ['PUT', '/auth/me/login', (r) => {
    const customer = me.customer(r);
    const b = r.body || {};
    if (b.password !== undefined && customer.demo_password && b.current_password !== customer.demo_password) fail(400, 'Your current password is not right.');
    if (b.username !== undefined) {
      const username = String(b.username || '').trim().toLowerCase();
      if (username && !/^[a-z0-9_][a-z0-9_.]{2,19}$/.test(username)) fail(400, 'Usernames are 3 to 20 letters, numbers, _ or dots.');
      if (username && state.customers.some((c) => c.username === username && c.id !== customer.id)) fail(409, 'Someone already has this username. Choose another one.', 'USERNAME_TAKEN');
      customer.username = username || null;
    }
    let recovery = null;
    if (b.password !== undefined) {
      demoPassword(b.password);
      customer.demo_password = b.password;
      customer.has_password = true;
      if (!customer.demo_recovery) {
        customer.demo_recovery = demoRecoveryCode();
        recovery = customer.demo_recovery;
      }
      customer.has_recovery_code = true;
    }
    return { customer: demoCustomerView(customer), ...(recovery ? { recovery_code: recovery } : {}) };
  }],
  ['POST', '/auth/me/recovery-code', (r) => {
    const customer = me.customer(r);
    if (!customer.demo_password || r.body.password !== customer.demo_password) fail(400, 'Your password is not right.');
    customer.demo_recovery = demoRecoveryCode();
    return { recovery_code: customer.demo_recovery };
  }],
  ['PATCH', '/auth/me/profile', (r) => {
    const customer = me.customer(r);
    ['name', 'phone_number', 'email', 'profile_image_url'].forEach((key) => {
      if (r.body[key] !== undefined) customer[key] = r.body[key];
    });
    if (r.body.profile_image_base64) customer.profile_image_url = r.body.profile_image_base64;
    return { customer };
  }],
  ['PUT', '/auth/me/location', () => ({ ok: true })],

  ['GET', '/home/categories', () => ({ categories: liveCategories() })],
  ['GET', '/home/feed', (r) => {
    const from = coordsOf(r.query);
    const vendors = filterVendors(visibleVendors(), r.query);
    const open = vendors.filter((v) => v.is_open);
    return {
      location: from ? { ...from, label: r.query.get('label') || 'Your location' } : { ...KIGALI, label: 'Kigali' },
      categories: liveCategories(),
      featured_vendors: [...open].sort((a, b) => b.rating - a.rating).slice(0, 6).map((v) => publicVendor(v, from)),
      nearby_vendors: sortVendors(open, r.query, from || KIGALI).map((v) => publicVendor(v, from)),
      popular_dishes: popularDishes(open),
      updated_at: nowIso(),
    };
  }],
  ['GET', '/home/vendors/nearby', (r) => {
    const from = coordsOf(r.query) || KIGALI;
    const radius = Number(r.query.get('radius')) || NEAR_RADIUS_KM;
    const list = sortVendors(
      filterVendors(visibleVendors(), r.query).filter((v) => v.is_open && distanceKm(from, vendorPoint(v)) <= radius),
      r.query,
      from,
    );
    const { page, limit, total, slice } = paginate(list, r.query, 6);
    return { vendors: slice.map((v) => publicVendor(v, from)), meta: { page, limit, total, offset: (page - 1) * limit, radius_km: radius } };
  }],
  ['GET', '/home/vendors', (r) => {
    const from = coordsOf(r.query);
    // Big events: only kitchens with an event package that fits the guests.
    const events = r.query.get('events') ? eventVendors(r.query, from) : null;
    const browse = browseParam(r.query);
    const byDepartment = (v) => Boolean(browse) && browseOfType(v.vendor_type) !== browse;
    // In a category: kitchens whose main type matches first, then department matches.
    const list = events || sortVendors(filterVendors(visibleVendors(), r.query), r.query, from).sort((a, b) => byDepartment(a) - byDepartment(b));
    const { page, limit, total, slice } = paginate(list, r.query, 9);
    return {
      vendors: events ? slice : slice.map((v) => ({ ...publicVendor(v, from), matched_by_department: byDepartment(v) })),
      meta: {
        page,
        limit,
        total,
        nearby_total: from ? list.filter((v) => distanceKm(from, vendorPoint(v)) <= NEAR_RADIUS_KM).length : 0,
        near_radius_km: NEAR_RADIUS_KM,
        location_used: Boolean(from),
      },
    };
  }],
  ['GET', '/home/vendors/map', (r) => {
    const from = coordsOf(r.query);
    const list = filterVendors(visibleVendors(), r.query).filter((v) => v.is_open);
    return { vendors: sortVendors(list, r.query, from).map((v) => publicVendor(v, from)) };
  }],
  ['GET', '/home/search', (r) => {
    const q = String(r.query.get('q') || '').trim().toLowerCase();
    const from = coordsOf(r.query);
    const dishes = liveItems().filter((item) => matches(item.name, q) || matches(item.description, q) || matches(categoryName(item.category_id), q));
    const vendors = visibleVendors().filter(
      (v) => serviceOfVendor(v) === 'food' && (matches(v.name, q) || matches(v.description, q) || matches(vendorTypeLabel(v.vendor_type), q) || v.categories.some((c) => matches(categoryName(c), q))),
    );
    return {
      query: q,
      dishes: dishes.map(publicDish),
      vendors: vendors.map((v) => publicVendor(v, from)),
      counts: { dishes: dishes.length, vendors: vendors.length },
    };
  }],
  // The whole site's search (the header) or one service's: asks the demo's own searches, like the backend.
  ['GET', '/search', (r) => {
    const q = String(r.query.get('q') || '').trim().slice(0, 60);
    const service = String(r.query.get('service') || 'all').toLowerCase();
    const SERVICES = ['food', 'grocery', 'marketplace', 'taxi', 'services'];
    if (service !== 'all' && !SERVICES.includes(service)) fail(400, 'Choose what to search.', 'VALIDATION_ERROR', { service: `all or one of: ${SERVICES.join(', ')}` });
    if (q.length < 2) return { query: q, service, groups: [] };
    const limit = service === 'all' ? 5 : 20;
    const ask = (path, params = {}) => {
      const res = handle({ ...r, method: 'GET', path, query: new URLSearchParams({ q, ...params }) });
      return res.status === 200 ? res.body : null;
    };
    const item = (f) => ({ kind: f.kind, id: String(f.id), title: f.title || '', subtitle: f.subtitle || '', image_url: f.image_url || null, price_rwf: Number.isFinite(f.price_rwf) ? f.price_rwf : null, price_label: f.price_label || null, link: f.link });
    const shop = (v, kind) => item({ kind, id: v.id, title: v.name, subtitle: [v.vendor_type_label, v.neighborhood].filter(Boolean).join(' · '), image_url: v.avatar_url || v.logo_url || v.banner_image_url, link: kind === 'kitchen' ? `/vendor/${v.id}` : `/vendor/${v.id}/store` });
    const product = (p, seller) => item({ kind: 'product', id: p.id, title: p.name, subtitle: seller?.name || '', image_url: p.image_url, price_rwf: p.price_rwf, link: seller?.id ? `/vendor/${seller.id}/store` : '/marketplace' });
    const shopsOf = (kind) => visibleVendors().filter((v) => (kind === 'marketplace' ? isShopType(v.vendor_type) : serviceOfVendor(v) === 'grocery' && !isShopType(v.vendor_type)) && matches(v.name, q.toLowerCase())).map((v) => publicVendor(v));
    const run = {
      food: () => {
        const found = ask('/home/search') || { vendors: [], dishes: [] };
        return [
          ...found.vendors.slice(0, limit).map((v) => shop(v, 'kitchen')),
          ...found.dishes.slice(0, limit).map((d) => item({ kind: 'dish', id: d.id, title: d.name, subtitle: d.vendor?.name, image_url: d.image_url, price_rwf: d.price_rwf, link: `/vendor/${d.vendor?.id}?dish=${d.id}` })),
        ];
      },
      grocery: () => [...((ask('/grocery/products', { limit: String(limit) }) || {}).products || []).map((p) => product(p, p.shop)), ...shopsOf('grocery').slice(0, limit).map((v) => shop(v, 'shop'))],
      marketplace: () => [...((ask('/marketplace/products', { limit: String(limit) }) || {}).products || []).map((p) => product(p, p.kitchen)), ...shopsOf('marketplace').slice(0, limit).map((v) => shop(v, 'shop'))],
      taxi: () => ((ask('/taxi/rides') || {}).rides || []).map((j) => item({ kind: 'ride', id: j.id, title: `${j.origin?.address || ''} → ${j.destination?.address || ''}`, subtitle: `${j.seats_available} ${j.seats_available === 1 ? 'seat' : 'seats'} free`, price_rwf: j.price_per_seat_rwf, link: `/taxi?service=ride&q=${encodeURIComponent(q)}` })),
      services: () => {
        if (!bearer(r)) return [];
        const has = (...texts) => texts.join(' ').toLowerCase().includes(q.toLowerCase());
        const svc = ((ask('/neighbour/services') || {}).services || []).filter((x) => has(x.name, x.category_label, x.description)).slice(0, limit).map((x) => item({ kind: 'service', id: x.id, title: x.name, subtitle: [x.category_label, x.provider?.name].filter(Boolean).join(' · '), image_url: x.image_url, price_rwf: x.price_rwf, price_label: x.price_label, link: `/neighbour/services?service=${x.id}` }));
        const cars = ((ask('/neighbour/rentals/vehicles') || {}).vehicles || []).filter((v) => has(v.title, v.category_label, v.brand, v.model)).slice(0, limit).map((v) => item({ kind: 'car', id: v.id, title: v.title, subtitle: [v.category_label, v.location?.label].filter(Boolean).join(' · '), image_url: v.images?.[0]?.url, price_rwf: v.daily_price_rwf, link: `/neighbour/services?cat=car_rental&vehicle=${v.id}` }));
        return [...svc, ...cars];
      },
    };
    const LABELS = { food: 'Food', grocery: 'Groceries', marketplace: 'Marketplace', taxi: 'Taxi', services: 'Nearby services' };
    const groups = [];
    for (const key of service === 'all' ? SERVICES : [service]) {
      let items = [];
      try { items = run[key](); } catch { items = []; }
      if (items.length) groups.push({ key, label: LABELS[key], items: items.slice(0, limit), total: items.length });
    }
    return { query: q, service, groups };
  }],
  // Every available dish, a page at a time (mirrors the backend's GET /home/dishes).
  ['GET', '/home/dishes', (r) => {
    const category = r.query.get('category') || r.query.get('category_id');
    const sort = r.query.get('sort') || 'recommended';
    const prep = (item) => item.preparation_time_minutes || findVendor(item.vendor_id)?.estimated_prep_time || 30;
    const rating = (item) => findVendor(item.vendor_id)?.rating || 0;
    const open = (item) => (findVendor(item.vendor_id)?.is_open === false ? 0 : 1);
    const ordered = (item) => item.orders_count ?? Number(item.is_popular);
    const sorters = {
      price_asc: (a, b) => a.price_rwf - b.price_rwf,
      price_desc: (a, b) => b.price_rwf - a.price_rwf,
      rating: (a, b) => rating(b) - rating(a),
      delivery_time: (a, b) => prep(a) - prep(b),
    };
    const list = liveItems()
      .filter((item) => item.is_available && !item.deleted_at && (!category || item.category_id === category))
      .sort((a, b) => {
        const primary = sorters[sort]?.(a, b);
        if (primary !== undefined) return primary || ordered(b) - ordered(a) || a.id.localeCompare(b.id);
        return open(b) - open(a) || ordered(b) - ordered(a) || rating(b) - rating(a) || a.name.localeCompare(b.name);
      });
    const { page, limit, total, slice } = paginate(list, r.query, 8);
    return {
      dishes: slice.map((item) => {
        const vendor = findVendor(item.vendor_id);
        const dish = publicDish(item);
        return {
          ...dish,
          category_id: item.category_id,
          category_name: dish.category,
          estimated_prep_time: prep(item),
          has_options: (item.options || []).length > 0,
          vendor: { ...dish.vendor, is_open: vendor.is_open !== false, opens_at: vendor.is_open === false ? demoNextOpening(vendor.hours) : null },
        };
      }),
      meta: { page, limit, total, has_more: page * limit < total, sort, category_id: category || null },
    };
  }],

  ['GET', '/vendors/categories', () => {
    const kitchens = visibleVendors().filter((v) => serviceOfVendor(v) === 'food');
    return {
      categories: BROWSE_CATEGORIES
        .map((c) => ({ code: c.code, label: c.label, vendor_count: kitchens.filter((v) => demoOfferings(v).includes(c.code)).length }))
        .filter((c) => c.vendor_count > 0),
    };
  }],
  // ?service=food (default) | grocery | all, like the real API.
  ['GET', '/vendors/types', (r) => {
    const raw = r.query.get('service');
    const list = raw === 'all' ? ALL_SELLER_TYPES : raw === 'grocery' ? ALL_SELLER_TYPES.filter((t) => t.service === 'grocery') : (serviceParam(r.query), VENDOR_TYPES);
    const view = list.map(({ code, label, description, service }) => ({ code, label, description, service, default_categories: [] }));
    return { vendor_types: view, types: view, services: SERVICES.map(({ code, label, description, sellerLabel }) => ({ code, label, description, seller_label: sellerLabel })) };
  }],
  // TAXI is closed in the demo, as on a server without TAXI_ENABLED.
  ['GET', '/taxi/status', () => ({ open: false, seats_max: 8, payment_methods: ['mobile_money'], unpaid_minutes: 15 })],
  ...[
    ['GET', '/taxi/driver'], ['POST', '/taxi/driver'], ['GET', '/taxi/driver/journeys'], ['POST', '/taxi/routes/preview'],
    ['POST', '/taxi/journeys'], ['GET', '/taxi/journeys/:id'], ['PATCH', '/taxi/journeys/:id'], ['POST', '/taxi/journeys/:id/publish'],
    ['POST', '/taxi/journeys/:id/cancel'],
    ['GET', '/taxi/rides'], ['POST', '/taxi/journeys/:id/quote'], ['POST', '/taxi/journeys/:id/bookings'], ['GET', '/taxi/bookings'], ['GET', '/taxi/bookings/:id'],
    ['POST', '/taxi/bookings/:id/:action'],
    ['GET', '/admin/taxi/drivers'], ['GET', '/admin/taxi/drivers/:id'], ['POST', '/admin/taxi/drivers/:id/review'],
    ['POST', '/taxi/journeys/:id/start'], ['POST', '/taxi/journeys/:id/location'], ['POST', '/taxi/journeys/:id/complete'],
    ['GET', '/taxi/bookings/:id/messages'], ['POST', '/taxi/bookings/:id/messages'], ['POST', '/taxi/bookings/:id/payment/check'],
    ['GET', '/taxi/driver/earnings'], ['POST', '/taxi/driver/payouts'], ['GET', '/taxi/safety'], ['PUT', '/taxi/safety'],
    ['POST', '/taxi/reports'], ['GET', '/taxi/shared/:token'],
    ['PUT', '/taxi/driver/availability'], ['POST', '/taxi/hire/vehicles'], ['POST', '/taxi/hire'],
    ['PATCH', '/taxi/driver'], ['GET', '/taxi/taxis'], ['GET', '/taxi/move/vehicles'], ['POST', '/taxi/journeys/:id/accept'],
    ['POST', '/taxi/bookings/:id/items-photo'],
    ['GET', '/admin/taxi/overview'], ['GET', '/admin/taxi/journeys'], ['GET', '/admin/taxi/bookings'], ['POST', '/admin/taxi/bookings/:id/resolve'],
    ['GET', '/admin/taxi/reports'], ['POST', '/admin/taxi/reports/:id'], ['GET', '/admin/taxi/payouts'],
    ['POST', '/admin/taxi/payouts/:id/complete'], ['POST', '/admin/taxi/payouts/:id/fail'],
  ].map(([method, path]) => [method, path, () => {
    // Admin lists are empty in the demo (nobody drives); everything else: Taxi is closed.
    const empty = {
      '/admin/taxi/drivers': { items: [], counts: { pending: 0, approved: 0, rejected: 0, suspended: 0 } },
      '/admin/taxi/journeys': { items: [] },
      '/admin/taxi/bookings': { items: [] },
      '/admin/taxi/reports': { items: [] },
      '/admin/taxi/payouts': { items: [] },
      '/admin/taxi/overview': {
        open: false, drivers: {}, journeys: {}, bookings: {}, open_reports: 0, urgent_reports: 0,
        money: { held_rwf: 0, drivers_owed_rwf: 0, collected_rwf: 0, platform_fees_rwf: 0, paid_out_rwf: 0 },
        policy: { platform_fee_percent: 10, free_cancel_minutes: 60, late_cancel_fee_percent: 50, no_show_fee_percent: 50, dispute_window_hours: 72, min_payout_rwf: 1000, payment_methods: ['mobile_money', 'cash'] },
      },
    };
    if (method === 'GET' && empty[path]) return empty[path];
    if (path.startsWith('/admin/') && method === 'GET') return fail(404, 'Not found.', 'NOT_FOUND');
    return fail(403, 'KitchenLink Taxi is not open yet.', 'TAXI_NOT_OPEN');
  }]),
  // The adverts in each service's hero (the backend's heroAdvertService: default slides until an admin adds some).
  ['GET', '/home/hero-adverts', (r) => {
    const service = heroService(r.query.get('service'));
    const now = Date.now();
    const running = heroAdverts()
      .filter((a) => a.service === service && a.is_active && (!a.starts_at || Date.parse(a.starts_at) <= now) && (!a.ends_at || Date.parse(a.ends_at) > now))
      .sort((a, b) => a.sort_order - b.sort_order)
      .slice(0, 12);
    const pick = ({ id, title, text, image_url, link, is_default }) => ({ id, service, title, text, image_url, link, is_default });
    return { service, interval_seconds: 5, is_default: !running.length, adverts: (running.length ? running : HERO_DEFAULTS[service]).map(pick), advertise: heroTerms() };
  }],
  // Adverts customers pay for (the backend's heroAdvertService): ask, a super admin approves, then pay.
  ['GET', '/hero-adverts/terms', () => heroTerms()],
  ['GET', '/hero-adverts/mine', (r) => {
    const customer = me.customer(r);
    return { ...heroTerms(), adverts: heroAdverts().filter((a) => a.customer_id === customer.id).reverse().map(heroMine) };
  }],
  ['POST', '/hero-adverts', (r) => {
    const customer = me.customer(r);
    const body = r.body || {};
    const service = heroService(body.service);
    const title = String(body.title || '').trim() || fail(400, 'Give the advert a title.');
    if (!String(body.image_base64 || '').startsWith('data:')) fail(400, 'Add a picture for the advert.');
    const weeks = Number(body.weeks ?? 1);
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) fail(400, 'Choose between 1 and 12 weeks.');
    const advert = {
      id: nextId('ad'), service, title, text: String(body.text || '').trim().slice(0, 160), image_url: body.image_base64, link: heroLink(body.link),
      sort_order: 100, is_active: false, starts_at: null, ends_at: null, is_default: false, created_at: nowIso(),
      source: 'customer', customer_id: customer.id, customer: { id: customer.id, name: customer.name || 'Customer', phone: customer.phone || '' },
      review_status: 'pending', reject_reason: '', weeks, price_rwf: weeks * 3000, payment_status: 'unpaid', paid_rwf: 0, paid_at: null,
    };
    heroAdverts().push(advert);
    return { advert: heroMine(advert) };
  }],
  ['DELETE', '/hero-adverts/:id', (r, p) => {
    const customer = me.customer(r);
    const list = heroAdverts();
    const i = list.findIndex((a) => a.id === p.id && a.customer_id === customer.id);
    if (i < 0) fail(404, 'That advert was not found.');
    if (!heroMine(list[i]).can_withdraw) fail(409, 'This advert can no longer be withdrawn.');
    list.splice(i, 1);
    return { ok: true };
  }],
  ['POST', '/hero-adverts/:id/pay', (r, p) => {
    const customer = me.customer(r);
    const advert = heroAdverts().find((a) => a.id === p.id && a.customer_id === customer.id) || fail(404, 'That advert was not found.');
    if (heroStatus(advert) !== 'awaiting_payment') fail(409, advert.review_status === 'pending' ? 'KitchenLink has not approved this advert yet.' : 'This advert cannot be paid now.');
    const now = Date.now();
    Object.assign(advert, { payment_status: 'paid', paid_rwf: advert.price_rwf, paid_at: nowIso(), is_active: true, starts_at: new Date(now).toISOString(), ends_at: new Date(now + advert.weeks * 7 * 86400000).toISOString() });
    return { payment_status: 'paid', advert: heroMine(advert) };
  }],
  ['POST', '/hero-adverts/:id/payment/check', (r, p) => {
    const customer = me.customer(r);
    const advert = heroAdverts().find((a) => a.id === p.id && a.customer_id === customer.id) || fail(404, 'That advert was not found.');
    return { payment_status: advert.payment_status, advert: heroMine(advert) };
  }],
  ['POST', '/admin/hero-adverts/:id/approve', (r, p) => {
    const advert = heroAdverts().find((a) => a.id === p.id) || fail(404, 'That advert was not found.');
    if (advert.source !== 'customer' || advert.review_status !== 'pending') fail(409, 'Only an advert waiting for review can be approved.');
    advert.review_status = 'approved';
    return { advert: heroAdminView(advert) };
  }],
  ['POST', '/admin/hero-adverts/:id/reject', (r, p) => {
    const advert = heroAdverts().find((a) => a.id === p.id) || fail(404, 'That advert was not found.');
    if (advert.source !== 'customer' || advert.review_status !== 'pending') fail(409, 'Only an advert waiting for review can be rejected.');
    const reason = String(r.body?.reason || '').trim() || fail(400, 'Say why, so they can fix it.');
    Object.assign(advert, { review_status: 'rejected', reject_reason: reason });
    return { advert: heroAdminView(advert) };
  }],
  ['GET', '/admin/hero-adverts', (r) => ({
    services: HERO_SERVICES,
    interval_seconds: 5,
    adverts: heroAdverts().filter((a) => !r.query.get('service') || a.service === r.query.get('service')).sort((a, b) => a.service.localeCompare(b.service) || a.sort_order - b.sort_order).map(heroAdminView),
    defaults: HERO_DEFAULTS,
    advertise: heroTerms(),
    pending_requests: heroAdverts().filter((a) => a.source === 'customer' && a.review_status === 'pending').length,
  })],
  ['POST', '/admin/hero-adverts', (r) => {
    const body = heroBody(r.body);
    const service = heroService(body.service);
    const title = String(body.title || '').trim();
    if (!title) fail(400, 'Give the advert a title.');
    const image = body.image_url;
    if (!image) fail(400, 'Add a picture for the advert.');
    const advert = {
      id: nextId('ad'), service, title, text: String(body.text || '').trim(), image_url: image,
      link: heroLink(body.link), sort_order: body.sort_order !== undefined && body.sort_order !== '' ? Number(body.sort_order) : heroAdverts().filter((a) => a.service === service).length,
      is_active: body.is_active === undefined ? true : String(body.is_active) === 'true', starts_at: body.starts_at || null, ends_at: body.ends_at || null,
      is_default: false, created_at: nowIso(),
    };
    heroAdverts().push(advert);
    return { advert };
  }],
  ['PATCH', '/admin/hero-adverts/:id', (r, p) => {
    const advert = heroAdverts().find((a) => a.id === p.id) || fail(404, 'That advert was not found.');
    const body = heroBody(r.body);
    if (body.service !== undefined) advert.service = heroService(body.service);
    if (body.title !== undefined) advert.title = String(body.title).trim() || fail(400, 'Give the advert a title.');
    if (body.text !== undefined) advert.text = String(body.text).trim();
    if (body.link !== undefined) advert.link = heroLink(body.link);
    if (body.image_url) advert.image_url = body.image_url;
    if (body.sort_order !== undefined && body.sort_order !== '') advert.sort_order = Number(body.sort_order);
    if (body.is_active !== undefined) advert.is_active = String(body.is_active) === 'true';
    if (body.starts_at !== undefined) advert.starts_at = body.starts_at || null;
    if (body.ends_at !== undefined) advert.ends_at = body.ends_at || null;
    return { advert };
  }],
  ['DELETE', '/admin/hero-adverts/:id', (r, p) => {
    const list = heroAdverts();
    const i = list.findIndex((a) => a.id === p.id);
    if (i < 0) fail(404, 'That advert was not found.');
    const [advert] = list.splice(i, 1);
    return { ok: true, advert };
  }],
  ['GET', '/home/services', () => ({
    services: HOME_SERVICES.map(({ code, label, description, sellerLabel }) => ({
      code, label, description, seller_label: sellerLabel,
      available: code !== 'taxi',
      status: code === 'taxi' ? 'coming_soon' : 'open',
      ...(code === 'grocery' ? { seller_count: visibleVendors().filter((v) => serviceOfVendor(v) === 'grocery').length } : {}),
    })),
  })],
  ['GET', '/vendors/specials', (r) => {
    const from = coordsOf(r.query);
    return {
      specials: Object.keys(state.specials)
        .map(findVendor)
        .filter((v) => v && v.status === 'approved' && state.specials[v.id]?.is_active)
        .map((v) => publicVendor(v, from)),
    };
  }],
  ['GET', '/vendors/offers', (r) => {
    const from = coordsOf(r.query);
    return {
      offers: state.offers
        .filter((o) => findVendor(o.vendor_id)?.status === 'approved')
        .sort((a, b) => a.offer_date.localeCompare(b.offer_date))
        .map((o) => ({ ...o, vendor: publicVendor(findVendor(o.vendor_id), from) })),
    };
  }],
  ['GET', '/vendors/:id', (r, p) => publicVendorDetail(p.id)],
  ['GET', '/vendors/:id/delivery-quote', (r, p) => {
    const vendor = findVendor(p.id) || fail(404, 'Kitchen not found.');
    const km = distanceKm(vendorPoint(vendor), coordsOf(r.query) || KIGALI);
    return {
      fulfillment: 'delivery',
      delivery_fee_rwf: feeForKm(km),
      distance_km: km,
      distance_m: Math.round(km * 1000),
      duration_minutes: Math.round(8 + km * 3),
      distance_source: 'estimate',
      pickup: { address: vendor.address || null, neighborhood: vendor.neighborhood || null },
      pricing: { mode: feeMode() },
    };
  }],

  ['GET', '/banks', () => ({
    banks: state.banks.map((bank) => ({
      name: bank.name,
      min: bank.digits_min ?? 6,
      max: bank.digits_max ?? 30,
      exact: bank.digits_min != null && bank.digits_min === bank.digits_max,
    })),
    general: { min: 6, max: 30, exact: false },
  })],
  ['GET', '/geo/places/autocomplete', (r) => {
    const q = String(r.query.get('q') || '').toLowerCase();
    return {
      suggestions: KIGALI_PLACES.filter(([name]) => matches(name, q)).slice(0, 6).map(([name, lat, lng]) => ({
        id: `place-${name.toLowerCase()}`, name, secondary: 'Kigali, Rwanda', kind: 'area', lat, lng, bounds: [lng - 0.01, lat - 0.01, lng + 0.01, lat + 0.01],
      })),
    };
  }],
  ['GET', '/geo/places/details', (r) => {
    const place = KIGALI_PLACES.find(([name]) => `place-${name.toLowerCase()}` === r.query.get('id')) || fail(404, 'Place not found.');
    const [name, lat, lng] = place;
    return { id: r.query.get('id'), name, kind: 'area', lat, lng, bounds: [lng - 0.01, lat - 0.01, lng + 0.01, lat + 0.01], zone: null };
  }],
  ['GET', '/geo/places/reverse', (r) => {
    const at = coordsOf(r.query) || KIGALI;
    const [area] = [...KIGALI_PLACES].sort((a, b) => distanceKm(at, { lat: a[1], lng: a[2] }) - distanceKm(at, { lat: b[1], lng: b[2] }))[0];
    return { area, street: '' };
  }],

  ['GET', '/cart', (r) => cartView(me.customer(r).id, serviceParam(r.query))],
  ['PUT', '/cart', (r) => setCartLines(me.customer(r).id, r.body.items || [])],
  ['DELETE', '/cart', (r) => setCartLines(me.customer(r).id, [], serviceParam(r.query))],
  ['POST', '/cart', (r) => {
    const customer = me.customer(r);
    if (r.body.product_id) {
      // A store product, in the same cart as the dishes (one kitchen per cart).
      const product = (state.moduleData?.products || []).find((x) => x.id === r.body.product_id && x.status === 'published') || fail(404, 'Product not found.');
      if (product.variants.length && !r.body.variant_id) fail(400, 'Pick an option (size, colour …).', 'VALIDATION_ERROR');
      // A grocery shop's products go in the grocery basket, a kitchen's in the food one.
      const service = serviceOfVendor(findVendor(product.vendor_id));
      const current = cartsFor(service)[customer.id] || { vendor_id: null, items: [] };
      if (current.vendor_id && current.vendor_id !== product.vendor_id && current.items.length) {
        fail(409, `Your ${service === 'grocery' ? 'grocery basket' : 'cart'} already has items from ${findVendor(current.vendor_id)?.name || 'another seller'}. Clear it before adding items from a different ${service === 'grocery' ? 'shop' : 'kitchen'}.`, 'CART_VENDOR_CONFLICT', { service });
      }
      const lines = [...current.items];
      const same = lines.find((l) => l.product_id === product.id && (l.variant_id || null) === (r.body.variant_id || null));
      const substitution = ['similar', 'ask', 'none'].includes(r.body.substitution) ? r.body.substitution : undefined;
      if (same) { same.quantity += Number(r.body.quantity) || 1; if (substitution) same.substitution = substitution; }
      else lines.push({ line_id: nextId('cartline'), product_id: product.id, variant_id: r.body.variant_id || null, quantity: Number(r.body.quantity) || 1, substitution: substitution || 'similar' });
      cartsFor(service)[customer.id] = { vendor_id: product.vendor_id, items: lines };
      return cartView(customer.id, service);
    }
    const item = findItem(r.body.menu_item_id) || fail(404, 'That dish is no longer on the menu.');
    const cart = state.carts[customer.id] || { vendor_id: null, items: [] };
    // A basket holds one kitchen at a time: a dish from another kitchen starts a new basket.
    const lines = cart.vendor_id === item.vendor_id ? [...cart.items] : [];
    const line = lines.find((l) => l.menu_item_id === item.id);
    if (line) line.quantity += Number(r.body.quantity) || 1;
    else lines.push({ menu_item_id: item.id, quantity: Number(r.body.quantity) || 1 });
    return setCartLines(customer.id, lines);
  }],
  ['PATCH', '/cart/:id', (r, p) => {
    const customer = me.customer(r);
    const service = lineService(customer.id, p.id);
    if (r.body.substitution !== undefined && !['similar', 'ask', 'none'].includes(r.body.substitution)) fail(400, 'substitution must be similar, ask or none.', 'VALIDATION_ERROR', { substitution: 'similar, ask or none' });
    const lines = (cartsFor(service)[customer.id]?.items || []).map((l) => (l.menu_item_id === p.id || l.line_id === p.id ? { ...l, quantity: Number(r.body.quantity), ...(r.body.substitution && l.product_id ? { substitution: r.body.substitution } : {}) } : l));
    return setCartLines(customer.id, lines, service);
  }],
  ['DELETE', '/cart/:id', (r, p) => {
    const customer = me.customer(r);
    const service = lineService(customer.id, p.id);
    return setCartLines(customer.id, (cartsFor(service)[customer.id]?.items || []).filter((l) => l.menu_item_id !== p.id && l.line_id !== p.id), service);
  }],

  ['GET', '/wishlist', (r) => wishlistView(me.customer(r).id)],
  ['POST', '/wishlist', (r) => {
    const customer = me.customer(r);
    const list = (state.wishlists[customer.id] = state.wishlists[customer.id] || []);
    if (!list.some((e) => e.menu_item_id === r.body.menu_item_id)) list.unshift({ menu_item_id: r.body.menu_item_id, added_at: nowIso() });
    return wishlistView(customer.id);
  }],
  ['DELETE', '/wishlist/:id', (r, p) => {
    const customer = me.customer(r);
    state.wishlists[customer.id] = (state.wishlists[customer.id] || []).filter((e) => e.menu_item_id !== p.id);
    return wishlistView(customer.id);
  }],

  ['GET', '/orders/payment-methods', () => ({
    methods: [
      { code: 'mobile_money', label: 'Mobile Money', enabled: true },
      { code: 'card', label: 'Cards', enabled: true },
      { code: 'ekash', label: 'eKash', enabled: true },
      { code: 'wallet', label: 'Wallet', enabled: true },
    ],
  })],
  ['GET', '/orders/refunds', (r) => {
    me.customer(r);
    return { refunds: [] };
  }],
  ['POST', '/orders/checkout', (r) => createOrderFromCart(me.customer(r), r.body)],
  ['GET', '/orders', (r) => {
    const customer = me.customer(r);
    // Optional ?service=food|grocery; every order otherwise.
    const service = r.query.get('service') ? serviceParam(r.query) : null;
    const list = state.orders.filter((o) => o.customer_id === customer.id && (!service || (o.service || 'food') === service));
    const { page, limit, total, slice } = paginate(list, r.query, 50);
    return { orders: slice.map(customerOrder), meta: { page, limit, total } };
  }],
  ['GET', '/orders/:id', (r, p) => customerOrder(customerOwned(r, p.id))],
  // GROCERIES ("ask me first"): yes packs the shop's replacement (never for more), no takes the item off.
  ['POST', '/orders/:id/items/:itemId/substitution', (r, p) => {
    const order = customerOwned(r, p.id);
    const item = order.items.find((i) => i.id === p.itemId && !i.cancelled) || fail(404, 'This item is not on the order.', 'ITEM_NOT_FOUND');
    const offer = item.proposed_substitute || fail(409, 'The shop is not waiting for an answer about this item.', 'NO_SUBSTITUTE_PENDING');
    if (typeof r.body.accept !== 'boolean') fail(400, 'Say yes or no.', 'VALIDATION_ERROR', { accept: 'true or false' });
    const reduction = r.body.accept ? item.subtotal_rwf - Math.min(item.subtotal_rwf, offer.subtotal_rwf) : item.subtotal_rwf;
    if (r.body.accept) {
      Object.assign(item, { substituted_for: item.name, name: offer.name, product_id: offer.product_id, variant_id: offer.variant_id, image_url: offer.image_url, unit: offer.unit, unit_amount: offer.unit_amount, subtotal_rwf: item.subtotal_rwf - reduction, price_rwf: Math.floor((item.subtotal_rwf - reduction) / item.quantity), proposed_substitute: null });
    } else {
      Object.assign(item, { cancelled: true, service_status: 'cancelled', proposed_substitute: null });
    }
    order.subtotal_rwf -= reduction;
    order.total_rwf -= reduction;
    return { order_id: order.id, cancelled: false, refund_rwf: order.payment_status === 'paid' ? reduction : 0, total_rwf: order.total_rwf };
  }],
  ['POST', '/orders/:id/review', (r, p) => {
    const order = customerOwned(r, p.id);
    if (order.status !== 'delivered') fail(409, 'You can review an order once you have received it.', 'ORDER_NOT_FINISHED');
    if (order.my_review) fail(409, 'You already rated this order.', 'FEEDBACK_EXISTS');
    const rating = Math.round(Number(r.body.rating));
    if (!(rating >= 1 && rating <= 5)) fail(400, 'rating must be 1 to 5.', 'VALIDATION_ERROR', { rating: '1-5' });
    order.my_review = { rating, comment: String(r.body.comment || '').slice(0, 1000) };
    return { id: nextId('fb'), order_id: order.id, ...order.my_review };
  }],
  // GROCERIES: products of every grocery shop matching a search, cheapest per unit first.
  ['GET', '/grocery/products', (r) => {
    const q = String(r.query.get('q') || '').trim().toLowerCase();
    if (q.length < 2) return { products: [] };
    ensureModuleData(state);
    const shops = new Map(state.vendors.filter((v) => serviceOfVendor(v) === 'grocery' && v.status === 'approved').map((v) => [v.id, v]));
    return {
      products: (state.moduleData?.products || [])
        .filter((x) => shops.has(x.vendor_id) && x.status === 'published' && `${x.name} ${x.brand} ${x.description}`.toLowerCase().includes(q))
        .map((x) => {
          const shop = shops.get(x.vendor_id);
          const left = !x.track_stock ? null : x.variants.length ? x.variants.reduce((n, v) => n + v.stock, 0) : x.stock;
          return { id: x.id, name: x.name, brand: x.brand || '', image_url: x.image_url || '', price_rwf: x.price_rwf, unit: x.unit || 'piece', unit_amount: x.unit_amount || 1, step_label: quantityLabel(1, x.unit || 'piece', x.unit_amount || 1), unit_price_rwf: unitPrice(x.price_rwf, x.unit_amount || 1), has_variants: x.variants.length > 0, in_stock: left === null || left > 0, shop: { id: shop.id, name: shop.name, is_open: shop.is_open !== false, service: 'grocery' } };
        })
        .sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || a.unit_price_rwf - b.unit_price_rwf)
        .slice(0, Math.min(60, Number(r.query.get('limit')) || 30)),
    };
  }],
  ['GET', '/orders/:id/track', (r, p) => customerOrder(customerOwned(r, p.id))],
  ['POST', '/orders/:id/pay', (r, p) => {
    const order = customerOwned(r, p.id);
    order.payment_status = 'paid';
    return customerOrder(order);
  }],
  ['POST', '/orders/:id/delivery-code/resend', () => ({ sent: true, channel: 'email', sent_to: 'de•••@example.com' })],
  ['POST', '/orders/:id/cancel', (r, p) => {
    const order = customerOwned(r, p.id);
    if (!['placed', 'confirmed', 'preparing', 'ready'].includes(order.status)) fail(400, 'This order can no longer be cancelled.');
    order.auto = false;
    order.cancel_reason = r.body?.reason || 'Cancelled by the customer';
    setStatus(order, 'cancelled', order.cancel_reason);
    return customerOrder(order);
  }],

  ...notificationRoutes('/notifications', (r) => `customer:${me.customer(r).id}`),
  ...chatRoutes('customer'),
  ['POST', '/chats/with/:vendorId', (r, p) => {
    const customer = me.customer(r);
    findVendor(p.vendorId) || fail(404, 'Kitchen not found.');
    // Customers can only message kitchens they have placed an order with.
    if (!state.orders.some((o) => o.customer_id === customer.id && o.vendor_id === p.vendorId)) {
      fail(403, 'Place an order with this kitchen first, then you can message it.', 'NO_ORDER_WITH_VENDOR');
    }
    let chat = state.chats.find((c) => c.customer_id === customer.id && c.vendor_id === p.vendorId);
    if (!chat) {
      chat = { id: nextId('chat'), customer_id: customer.id, vendor_id: p.vendorId, messages: [], read_by_customer: true, read_by_vendor: true };
      state.chats.unshift(chat);
    }
    return { conversation: conversationFor(chat, 'customer') };
  }],
  ...supportRoutes('customer', '/support'),
];

function customerOwned(request, id) {
  const customer = me.customer(request);
  const order = findOrder(id);
  if (order.customer_id !== customer.id) fail(404, 'Order not found.');
  return order;
}

/* -------------------------------- vendor --------------------------------- */

const vendorOrders = (vendor) => state.orders.filter((o) => o.vendor_id === vendor.id);

function rawMenuItem(item) {
  return {
    id: item.id,
    name: item.name,
    category: { id: item.category_id, name: categoryName(item.category_id) },
    price_rwf: item.price_rwf,
    preparation_time_minutes: item.preparation_time_minutes,
    description: item.description,
    image_url: item.image_url,
    is_available: item.is_available,
    is_preorder: item.is_preorder,
    preorder_cutoff: item.preorder_cutoff,
    is_popular: Boolean(item.is_popular),
    is_best_seller: Boolean(item.is_best_seller),
    is_kitchen_best_seller: Boolean(item.is_kitchen_best_seller),
    popularity_score: item.popularity_score ?? 0,
    department_id: item.department_id || null,
    preparation_notes: item.preparation_notes || '',
    options: item.options,
  };
}

/** Reads the dashboard's multipart menu form into a menu item patch. */
function menuPatch(form) {
  const get = (key) => (form?.get ? form.get(key) : form?.[key]);
  const patch = {};
  ['name', 'description', 'preorder_cutoff'].forEach((key) => {
    if (get(key) != null) patch[key] = String(get(key));
  });
  if (get('price_rwf') != null) patch.price_rwf = Number(get('price_rwf'));
  if (get('preparation_time_minutes') != null) patch.preparation_time_minutes = Number(get('preparation_time_minutes'));
  // (Popularity fields are the system's: a kitchen can't set them.)
  ['is_available', 'is_preorder'].forEach((key) => {
    if (get(key) != null) patch[key] = String(get(key)) === 'true';
  });
  if (get('category_id')) patch.category_id = String(get('category_id'));
  if (get('department_id') != null) patch.department_id = String(get('department_id')) || null;
  if (get('preparation_notes') != null) patch.preparation_notes = String(get('preparation_notes'));
  try {
    if (get('options')) patch.options = JSON.parse(get('options'));
  } catch {
    /* keep the old options */
  }
  const image = get('image');
  if (image && typeof image === 'object') patch.image_url = URL.createObjectURL(image);
  else if (get('image_url')) patch.image_url = String(get('image_url'));
  if (String(get('image_clear')) === 'true') patch.image_url = '';
  return patch;
}

function vendorDashboard(vendor) {
  const orders = vendorOrders(vendor);
  const count = (statuses) => orders.filter((o) => statuses.includes(VENDOR_STATUS[o.status])).length;
  const today = orders.filter((o) => isToday(o.created_at));
  const totals = vendorTotals(vendor);
  const withdrawn = withdrawnBy(`vendor:${vendor.id}`);
  return {
    today_orders: today.length,
    new_orders: count(['new']),
    preparing_orders: count(['accepted', 'preparing']),
    ready_orders: count(['ready']),
    completed_orders_total: count(['completed']),
    cancelled_orders: count(['cancelled']),
    today_sales_rwf: today.filter((o) => o.status !== 'cancelled').reduce((sum, o) => sum + o.subtotal_rwf, 0),
    total_sales_rwf: totals.sales,
    commission_percent: COMMISSION_PERCENT,
    net_earned_rwf: totals.net,
    available_balance_rwf: totals.net - withdrawn,
    pending_balance_rwf: orders.filter((o) => OPEN.includes(o.status)).reduce((sum, o) => sum + moneySplit(o).payout, 0),
    withdrawn_rwf: withdrawn,
  };
}

function vendorOwned(request, id) {
  const vendor = me.vendor(request);
  const order = findOrder(id);
  if (order.vendor_id !== vendor.id) fail(404, 'Order not found.');
  return order;
}

const vendorRoutes = [
  ['POST', '/vendor/auth/send-otp', (r) => (String(r.body.phone || '').includes('@') ? { identifier: r.body.phone, identifier_type: 'email' } : { identifier: r.body.phone, phone_number: r.body.phone, dev_otp: DEMO_OTP })],
  ['POST', '/vendor/auth/verify-otp', (r) => {
    checkOtp(r.body.code);
    const vendor = state.vendors.find((v) => v.phone === r.body.phone) || findVendor(DEMO_IDS.vendor);
    sessions.vendor = vendor.id;
    return { token: TOKENS.vendor, vendor: vendorAccount(vendor) };
  }],
  ['POST', '/vendor/auth/logout', () => ({ ok: true })],
  ['POST', '/vendor/auth/register', (r) => {
    const form = r.body;
    const get = (key) => (form?.get ? form.get(key) : form?.[key]);
    const phone = String(get('phone') || '');
    if (state.vendors.some((v) => v.phone === phone)) fail(409, 'A kitchen with this phone number already exists.');
    const vendor = {
      ...findVendor(DEMO_IDS.vendor),
      id: nextId('v'),
      name: String(get('name') || 'New Kitchen'),
      owner_name: String(get('owner_name') || ''),
      phone,
      email: String(get('email') || ''),
      vendor_type: String(get('vendor_type') || 'restaurant'),
      description: String(get('description') || ''),
      categories: [],
      // Approved straight away so the demo can carry on into the dashboard.
      status: 'approved',
      total_sales_rwf: 0,
      rating: 0,
      reviews_count: 0,
      is_open: false,
      created_at: nowIso(),
    };
    state.vendors.push(vendor);
    notify('admin', 'vendor_registered', 'New kitchen registered', `${vendor.name} signed up.`);
    return { vendor: vendorAccount(vendor) };
  }],
  ['GET', '/vendor/auth/me', (r) => ({ vendor: vendorAccount(me.vendor(r)) })],
  ['GET', '/vendor/dashboard', (r) => vendorDashboard(me.vendor(r))],
  ['PATCH', '/vendor/profile', (r) => {
    const vendor = me.vendor(r);
    const b = r.body || {};
    ['name', 'owner_name', 'description', 'phone', 'email'].forEach((key) => {
      if (b[key] !== undefined) vendor[key] = b[key];
    });
    if (b.profile_image_base64) vendor.avatar = b.profile_image_base64;
    if (b.banner_image_base64) vendor.banner = b.banner_image_base64;
    if (b.location) {
      vendor.address = b.location.address ?? vendor.address;
      vendor.neighborhood = b.location.neighborhood ?? vendor.neighborhood;
      vendor.latitude = b.location.latitude ?? vendor.latitude;
      vendor.longitude = b.location.longitude ?? vendor.longitude;
    }
    if (Array.isArray(b.operating_hours)) vendor.hours = b.operating_hours;
    if (Array.isArray(b.food_category_ids)) vendor.categories = b.food_category_ids;
    return { vendor: vendorAccount(vendor) };
  }],
  ['POST', '/vendor/profile/type-request', (r) => {
    const vendor = me.vendor(r);
    vendor.vendor_type_request = {
      vendor_type: r.body.vendor_type,
      vendor_type_label: vendorTypeLabel(r.body.vendor_type),
      reason: r.body.reason || '',
      requested_at: nowIso(),
    };
    return { vendor: vendorAccount(vendor) };
  }],
  ['DELETE', '/vendor/profile/type-request', (r) => {
    const vendor = me.vendor(r);
    vendor.vendor_type_request = null;
    return { vendor: vendorAccount(vendor) };
  }],
  ['PATCH', '/vendor/availability', (r) => {
    const vendor = me.vendor(r);
    if (typeof r.body.is_open === 'boolean') vendor.is_open = r.body.is_open;
    if (r.body.latitude != null) {
      vendor.latitude = r.body.latitude;
      vendor.longitude = r.body.longitude;
    }
    return { vendor: vendorAccount(vendor) };
  }],
  ...notificationRoutes('/vendor/notifications', (r) => `vendor:${me.vendor(r).id}`),
  ...chatRoutes('vendor'),
  ...supportRoutes('vendor', '/vendor/support'),

  ['GET', '/vendor/menu', (r) => {
    const vendor = me.vendor(r);
    const items = state.menuItems.filter((item) => item.vendor_id === vendor.id).map(rawMenuItem);
    return { items, meta: { page: 1, limit: items.length, total: items.length } };
  }],
  ['POST', '/vendor/menu', (r) => {
    const vendor = me.vendor(r);
    const patch = menuPatch(r.body);
    if (!patch.name) fail(400, 'Give the dish a name.');
    const item = {
      id: nextId('m'),
      vendor_id: vendor.id,
      description: '',
      price_rwf: 0,
      category_id: vendor.categories[0] || state.categories[0].id,
      image_url: '',
      is_available: true,
      is_preorder: false,
      preorder_cutoff: '',
      preparation_time_minutes: 20,
      options: [],
      ...patch,
      popularity_score: 0,
      is_popular: false,
      is_best_seller: false,
      is_kitchen_best_seller: false,
      created_at: nowIso(),
    };
    state.menuItems.push(item);
    return { item: rawMenuItem(item) };
  }],
  ['PUT', '/vendor/menu/:id', (r, p) => {
    const vendor = me.vendor(r);
    const item = state.menuItems.find((m) => m.id === p.id && m.vendor_id === vendor.id) || fail(404, 'Dish not found.');
    Object.assign(item, menuPatch(r.body));
    return { item: rawMenuItem(item) };
  }],
  ['DELETE', '/vendor/menu/:id', (r, p) => {
    const vendor = me.vendor(r);
    state.menuItems = state.menuItems.filter((m) => !(m.id === p.id && m.vendor_id === vendor.id));
    return { ok: true };
  }],
  ['PATCH', '/vendor/menu/:id/availability', (r, p) => {
    const vendor = me.vendor(r);
    const item = state.menuItems.find((m) => m.id === p.id && m.vendor_id === vendor.id) || fail(404, 'Dish not found.');
    item.is_available = Boolean(r.body.is_available);
    return { item: rawMenuItem(item) };
  }],
  ['POST', '/vendor/menu/categories', (r) => {
    me.vendor(r);
    const name = String(r.body.name || '').trim() || fail(400, 'Name the category.');
    let category = state.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (!category) {
      category = { id: nextId('cat'), name, slug: name.toLowerCase(), icon_url: '🍽️', description: '', sort_order: state.categories.length, is_active: true, created_by_vendor: true };
      state.categories.push(category);
    }
    return { category };
  }],

  ['GET', '/vendor/orders', (r) => {
    const vendor = me.vendor(r);
    return { orders: vendorOrders(vendor).map(vendorOrder) };
  }],
  ['PATCH', '/vendor/orders/:id/status', (r, p) => {
    const order = vendorOwned(r, p.id);
    const next = r.body.status;
    if (!(VENDOR_NEXT[VENDOR_STATUS[order.status]] || []).includes(next) && next !== 'completed') {
      fail(400, 'This order cannot move to that status now.');
    }
    order.auto = false;
    const status = { accepted: 'confirmed', preparing: 'preparing', ready: 'ready', cancelled: 'cancelled', completed: 'delivered' }[next];
    if (status === 'cancelled') order.cancel_reason = 'Declined by the kitchen';
    setStatus(order, status);
    if (status === 'ready' && order.fulfillment === 'delivery') {
      notify(`driver:${DEMO_IDS.driver}`, 'delivery_offer', 'New delivery near you', `${findVendor(order.vendor_id).name} has an order ready (${order.order_number}).`);
    }
    return { order: vendorOrder(order) };
  }],
  ['POST', '/vendor/orders/:id/collect', (r, p) => {
    const order = vendorOwned(r, p.id);
    if (String(r.body.pickup_code).trim() !== order.pickup_code) {
      fail(400, `That code doesn't match. (Demo: the customer's code is ${order.pickup_code}.)`);
    }
    order.auto = false;
    setStatus(order, 'delivered', 'Collected at the kitchen');
    return { order: vendorOrder(order) };
  }],

  ['GET', '/vendor/special', (r) => ({ special: state.specials[me.vendor(r).id] || null })],
  ['PUT', '/vendor/special', (r) => {
    const vendor = me.vendor(r);
    state.specials[vendor.id] = { ...r.body, is_active: true, is_orderable: true, updated_at: nowIso() };
    return { special: state.specials[vendor.id] };
  }],
  ['DELETE', '/vendor/special', (r) => {
    delete state.specials[me.vendor(r).id];
    return { special: null };
  }],
  ['GET', '/vendor/offers', (r) => ({ offers: state.offers.filter((o) => o.vendor_id === me.vendor(r).id) })],
  ['POST', '/vendor/offers', (r) => {
    const vendor = me.vendor(r);
    const offer = { id: nextId('off'), vendor_id: vendor.id, title: r.body.title, details: r.body.details || '', offer_date: r.body.offer_date };
    state.offers.push(offer);
    return { offer };
  }],
  ['DELETE', '/vendor/offers/:id', (r, p) => {
    const vendor = me.vendor(r);
    state.offers = state.offers.filter((o) => !(o.id === p.id && o.vendor_id === vendor.id));
    return { ok: true };
  }],
  ['GET', '/vendor/ordering', (r) => {
    me.vendor(r);
    return { ordering: null };
  }],
  ['PUT', '/vendor/ordering', (r) => {
    me.vendor(r);
    return { ordering: null };
  }],

  ['GET', '/vendor/wallet', (r) => {
    const vendor = me.vendor(r);
    const totals = vendorTotals(vendor);
    const withdrawn = withdrawnBy(`vendor:${vendor.id}`);
    return {
      total_sales_rwf: totals.sales,
      net_earned_rwf: totals.net,
      withdrawn_rwf: withdrawn,
      available_balance_rwf: totals.net - withdrawn,
      payout_phone: vendor.phone,
      payout_name: vendor.owner_name,
      withdrawals: state.withdrawals.filter((w) => w.owner === `vendor:${vendor.id}`),
    };
  }],
  ['POST', '/vendor/wallet/withdrawals', (r) => {
    const vendor = me.vendor(r);
    return withdraw(`vendor:${vendor.id}`, r.body, vendorTotals(vendor).net - withdrawnBy(`vendor:${vendor.id}`));
  }],
];

/* -------------------------------- driver --------------------------------- */

const driverPoint = (driver) => (driver.latitude != null ? { lat: driver.latitude, lng: driver.longitude } : null);
const ACTIVE_DRIVER = ['assigned', 'picked_up', 'out_for_delivery'];

function driverOwned(request, deliveryId) {
  const driver = me.driver(request);
  const order = findOrder(String(deliveryId).replace(/^del-/, ''));
  return { driver, order };
}

function driverEarnings(driver) {
  const done = state.orders.filter((o) => o.driver_id === driver.id && o.status === 'delivered');
  const earned = (o) => Math.round((o.delivery_fee_rwf * DRIVER_SHARE_PERCENT) / 100);
  const today = done.filter((o) => isToday(o.completed_at || o.created_at));
  return { done, today, earned };
}

const driverRoutes = [
  ['POST', '/driver/auth/send-otp', (r) => (String(r.body.phone || '').includes('@') ? { identifier: r.body.phone, identifier_type: 'email' } : { identifier: r.body.phone, phone_number: r.body.phone, dev_otp: DEMO_OTP })],
  ['POST', '/driver/auth/verify-otp', (r) => {
    checkOtp(r.body.code);
    const driver = state.drivers.find((d) => d.phone === r.body.phone) || findDriver(DEMO_IDS.driver);
    sessions.driver = driver.id;
    return { token: TOKENS.driver, driver: driverAccount(driver) };
  }],
  ['POST', '/driver/auth/logout', () => ({ ok: true })],
  ['POST', '/driver/auth/register', (r) => {
    if (state.drivers.some((d) => d.phone === r.body.phone)) fail(409, 'A delivery worker with this phone number already exists.');
    const driver = {
      id: nextId('drv'),
      name: r.body.name,
      phone: r.body.phone,
      email: r.body.email || '',
      vehicle_type: r.body.vehicle_type || 'motorcycle',
      plate_number: r.body.plate_number || '',
      rating: 5,
      is_online: false,
      verification_status: 'approved',
      completed_deliveries: 0,
      total_earnings_rwf: 0,
      latitude: KIGALI.lat,
      longitude: KIGALI.lng,
      created_at: nowIso(),
    };
    state.drivers.push(driver);
    return { driver: driverAccount(driver) };
  }],
  ['GET', '/driver/auth/me', (r) => ({ driver: driverAccount(me.driver(r)) })],
  ['PATCH', '/driver/profile', (r) => {
    const driver = me.driver(r);
    ['name', 'phone', 'email', 'vehicle_type', 'plate_number'].forEach((key) => {
      if (r.body[key] !== undefined) driver[key] = r.body[key];
    });
    return { driver: driverAccount(driver) };
  }],
  ['PATCH', '/driver/availability', (r) => {
    const driver = me.driver(r);
    driver.is_online = Boolean(r.body.is_online);
    return { driver: driverAccount(driver), reassigned_deliveries: 0 };
  }],
  ['PATCH', '/driver/location', (r) => {
    const driver = me.driver(r);
    if (r.body.latitude != null) {
      driver.latitude = r.body.latitude;
      driver.longitude = r.body.longitude;
    }
    return { ok: true };
  }],
  ['GET', '/driver/stats', (r) => {
    const driver = me.driver(r);
    const account = driverAccount(driver);
    const { today, earned } = driverEarnings(driver);
    return {
      active_deliveries: account.active_deliveries_count,
      completed_today: today.length,
      earnings_today_rwf: today.reduce((sum, o) => sum + earned(o), 0),
      completed_total: driver.completed_deliveries,
      earnings_total_rwf: driver.total_earnings_rwf,
      rating: driver.rating,
      is_online: driver.is_online,
      status: account.status,
    };
  }],
  ['GET', '/driver/deliveries/available', (r) => {
    const driver = me.driver(r);
    if (!driver.is_online) return { deliveries: [] };
    const from = coordsOf(r.query) || driverPoint(driver);
    return {
      deliveries: state.orders
        .filter((o) => o.fulfillment === 'delivery' && o.status === 'ready' && !o.driver_id && !o.rejected_by.includes(driver.id))
        .map((o) => delivery(o, from)),
    };
  }],
  ['GET', '/driver/deliveries/active', (r) => {
    const driver = me.driver(r);
    const order = state.orders.find((o) => o.driver_id === driver.id && ACTIVE_DRIVER.includes(o.status));
    return { delivery: order ? delivery(order, driverPoint(driver)) : null };
  }],
  ['GET', '/driver/deliveries/history', (r) => {
    const driver = me.driver(r);
    return { deliveries: state.orders.filter((o) => o.driver_id === driver.id && ['delivered', 'cancelled'].includes(o.status)).map((o) => delivery(o)) };
  }],
  ['GET', '/driver/deliveries/earnings', (r) => {
    const driver = me.driver(r);
    const { done, today, earned } = driverEarnings(driver);
    return {
      today_rwf: today.reduce((sum, o) => sum + earned(o), 0),
      today_deliveries: today.length,
      total_rwf: driver.total_earnings_rwf,
      total_deliveries: driver.completed_deliveries,
      share_percent: DRIVER_SHARE_PERCENT,
      rating: driver.rating,
      deliveries: done.map((o) => delivery(o)),
      meta: { page: 1, limit: done.length, total: done.length },
    };
  }],
  ['POST', '/driver/deliveries/:id/accept', (r, p) => {
    const { driver, order } = driverOwned(r, p.id);
    if (order.driver_id && order.driver_id !== driver.id) fail(409, `Order ${order.order_number} has already been assigned to another delivery worker.`);
    order.auto = false;
    order.driver_id = driver.id;
    setStatus(order, 'assigned');
    return { delivery: delivery(order, driverPoint(driver)) };
  }],
  ['POST', '/driver/deliveries/:id/reject', (r, p) => {
    const { driver, order } = driverOwned(r, p.id);
    order.rejected_by.push(driver.id);
    return { ok: true };
  }],
  ['PATCH', '/driver/deliveries/:id/status', (r, p) => {
    const { driver, order } = driverOwned(r, p.id);
    if (order.driver_id !== driver.id) fail(403, 'This delivery is not yours.');
    if (!(DRIVER_NEXT[deliveryStatusOf(order)] || []).includes(r.body.status)) fail(400, 'This delivery cannot move to that status now.');
    order.auto = false;
    setStatus(order, r.body.status);
    return { delivery: delivery(order, driverPoint(driver)) };
  }],
  ['POST', '/driver/deliveries/:id/confirm-delivery', (r, p) => {
    const { driver, order } = driverOwned(r, p.id);
    if (order.driver_id !== driver.id) fail(403, 'This delivery is not yours.');
    if (String(r.body.otp_code || '').trim() !== order.delivery_code) {
      fail(400, `Wrong code. (Demo: the customer's code is ${order.delivery_code}.)`);
    }
    order.auto = false;
    setStatus(order, 'delivered', 'Delivered with the customer’s code');
    const earned = Math.round((order.delivery_fee_rwf * DRIVER_SHARE_PERCENT) / 100);
    driver.completed_deliveries += 1;
    driver.total_earnings_rwf += earned;
    return { earned_rwf: earned, delivery: delivery(order) };
  }],
  ...notificationRoutes('/driver/notifications', (r) => `driver:${me.driver(r).id}`),
  ...supportRoutes('driver', '/driver/support'),
  ['GET', '/driver/wallet', (r) => {
    const driver = me.driver(r);
    const owner = `driver:${driver.id}`;
    const processing = state.withdrawals.filter((w) => w.owner === owner && w.status === 'processing').reduce((sum, w) => sum + w.amount_rwf, 0);
    const withdrawn = withdrawnBy(owner);
    return {
      available_balance_rwf: driver.total_earnings_rwf - withdrawn,
      total_earnings_rwf: driver.total_earnings_rwf,
      withdrawn_rwf: withdrawn - processing,
      processing_rwf: processing,
      payout_phone: driver.phone,
      payout_name: driver.name,
      withdrawals: state.withdrawals.filter((w) => w.owner === owner),
    };
  }],
  ['POST', '/driver/wallet/withdrawals', (r) => {
    const driver = me.driver(r);
    const owner = `driver:${driver.id}`;
    return withdraw(owner, r.body, driver.total_earnings_rwf - withdrawnBy(owner));
  }],
];

/* --------------------------------- admin --------------------------------- */

const admin = (request) => {
  signedIn(request, 'admin');
  return adminProfile();
};

function adminList(list, query) {
  const { page, limit, total, slice } = paginate(list, query, 20);
  return { items: slice, page, limit, total };
}

/** Like the backend: approved (or suspended) kitchens change type only on request. */
function vendorTypeLocked(vendor) {
  const status = vendor.status || 'approved';
  return status === 'approved' || status === 'suspended';
}

function adminVendor(vendor) {
  return {
    id: vendor.id,
    name: vendor.name,
    owner_name: vendor.owner_name,
    vendor_type: vendor.vendor_type,
    vendor_type_label: vendorTypeLabel(vendor.vendor_type),
    vendor_type_request: vendor.vendor_type_request || null,
    // Approved kitchens: the type only changes through the vendor's request.
    vendor_type_locked: vendorTypeLocked(vendor),
    phone: vendor.phone,
    email: vendor.email || '',
    description: vendor.description,
    neighborhood: vendor.neighborhood,
    address: vendor.address,
    location: { address: vendor.address, neighborhood: vendor.neighborhood, latitude: vendor.latitude, longitude: vendor.longitude },
    status: vendor.status,
    is_open: vendor.is_open,
    rating: vendor.rating,
    total_sales_rwf: vendorTotals(vendor).sales,
    commission_percent: COMMISSION_PERCENT,
    nationwide: nationwideInfo(vendor),
    verification_documents: [],
    documents_reviewed_at: vendor.status === 'approved' ? vendor.created_at : null,
    created_at: vendor.created_at,
  };
}

function adminDriver(driver) {
  const account = driverAccount(driver);
  return {
    id: driver.id,
    name: driver.name,
    phone: driver.phone,
    email: driver.email || '',
    vehicle_type: driver.vehicle_type,
    plate_number: driver.plate_number,
    verification_status: driver.verification_status,
    status: driver.verification_status,
    is_online: driver.is_online,
    rating: driver.rating,
    active_deliveries_count: account.active_deliveries_count,
    completed_deliveries: driver.completed_deliveries,
    total_earnings_rwf: driver.total_earnings_rwf,
    location: { latitude: driver.latitude, longitude: driver.longitude, updated_at: driver.latitude != null ? nowIso() : null, counts_for_dispatch: driver.is_online },
    created_at: driver.created_at,
  };
}

const counts = (list, key) => list.reduce((acc, item) => ({ ...acc, [item[key]]: (acc[item[key]] || 0) + 1 }), {});

const searchFilter = (list, query, fields) => {
  const q = String(query.get('search') || '').trim().toLowerCase();
  return q ? list.filter((item) => fields.some((field) => matches(item[field], q))) : list;
};

function adminUsers() {
  return [
    ...state.customers.map((c) => ({ id: c.id, role: 'customer', name: c.name, identifier: c.phone_number, secondary: c.email || '', status: c.status, avatar_url: '', last_location: null, created_at: c.created_at })),
    ...state.vendors.map((v) => ({ id: v.id, role: 'vendor', name: v.name, identifier: v.phone, secondary: v.owner_name, status: v.status === 'suspended' ? 'suspended' : 'active', avatar_url: v.avatar, last_location: null, created_at: v.created_at })),
    ...state.drivers.map((d) => ({ id: d.id, role: 'driver', name: d.name, identifier: d.phone, secondary: d.vehicle_type, status: d.verification_status === 'suspended' ? 'suspended' : 'active', avatar_url: '', last_location: null, created_at: d.created_at })),
  ];
}

const paymentRows = () =>
  state.orders.map((o) => ({
    id: `pay-${o.id}`,
    order_id: o.id,
    order_number: o.order_number,
    customer: { name: findCustomer(o.customer_id)?.name },
    amount_rwf: o.total_rwf,
    method: o.payment_method,
    provider: o.payment_method,
    status: o.payment_status === 'paid' ? 'successful' : o.payment_status,
    created_at: o.created_at,
  }));

const adminRoutes = [
  ['POST', '/admin/auth/login', (r) => {
    const identifier = String(r.body.identifier || r.body.email || '').trim();
    const identifierKey = demoIdentifierKey(identifier);
    if (!identifier || !r.body.password) fail(400, 'Enter your account identifier and password.');
    const adminAccount = state.team.find((admin) => (
      admin.status !== 'deleted'
      && (demoIdentifierKey(admin.phone) === identifierKey || demoIdentifierKey(admin.email) === identifierKey)
    ));
    if (!adminAccount) fail(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    return { token: TOKENS.admin, admin: adminProfile() };
  }],
  ['POST', '/admin/auth/logout', () => ({ ok: true })],
  ['GET', '/admin/auth/me', (r) => ({ admin: admin(r), limits: { large_money_action_rwf: 50000 }, idle_timeout_minutes: 120 })],
  ...notificationRoutes('/admin/notifications', (r) => {
    admin(r);
    return 'admin';
  }),
  ['GET', '/admin/dashboard/overview', (r) => {
    admin(r);
    const today = state.orders.filter((o) => isToday(o.created_at));
    const sales = today.filter((o) => o.status !== 'cancelled').reduce((sum, o) => sum + o.subtotal_rwf, 0);
    const vendorCounts = counts(state.vendors, 'status');
    const driverCounts = counts(state.drivers, 'verification_status');
    return {
      commission_percent: COMMISSION_PERCENT,
      today: {
        orders: today.length,
        sales_rwf: sales,
        completed_orders: today.filter((o) => o.status === 'delivered').length,
        commission_rwf: Math.round((sales * COMMISSION_PERCENT) / 100),
        delivery_fees_rwf: today.reduce((sum, o) => sum + o.delivery_fee_rwf, 0),
      },
      orders: {
        pending: state.orders.filter((o) => o.status === 'placed').length,
        live: state.orders.filter((o) => OPEN.includes(o.status)).length,
      },
      deliveries: { active: state.orders.filter((o) => ACTIVE_DRIVER.includes(o.status)).length },
      complaints: { open: state.complaints.filter((c) => ['open', 'in_review'].includes(c.status)).length },
      vendors: { total: state.vendors.length, pending: vendorCounts.pending || 0, approved: vendorCounts.approved || 0, suspended: vendorCounts.suspended || 0 },
      drivers: { total: state.drivers.length, online: state.drivers.filter((d) => d.is_online).length, pending: driverCounts.pending || 0, suspended: driverCounts.suspended || 0 },
      customers: { total: state.customers.length, active: state.customers.filter((c) => c.status === 'active').length },
      operations: {
        orders_awaiting_driver: state.orders.filter((o) => o.fulfillment === 'delivery' && o.status === 'ready' && !o.driver_id).length,
        late_pickups_waiting: 0,
        late_pickups_pending_charge: 0,
        pickups_awaiting_collection: state.orders.filter((o) => o.fulfillment === 'pickup' && o.status === 'ready').length,
        pickups_locked: 0,
        kitchens_open: state.vendors.filter((v) => v.status === 'approved' && v.is_open).length,
        drivers_matchable: state.drivers.filter((d) => d.is_online && d.verification_status === 'approved').length,
        pickup_orders_last_24h: state.orders.filter((o) => o.fulfillment === 'pickup' && Date.now() - new Date(o.created_at) < 86400_000).length,
      },
      recent_orders: state.orders.slice(0, 8).map(adminOrder),
    };
  }],

  ['GET', '/admin/vendors/counts', (r) => {
    admin(r);
    const c = counts(state.vendors, 'status');
    return { total: state.vendors.length, pending: c.pending || 0, approved: c.approved || 0, rejected: c.rejected || 0, suspended: c.suspended || 0 };
  }],
  ['GET', '/admin/vendors', (r) => {
    admin(r);
    const status = r.query.get('status');
    const byStatus = state.vendors.filter((v) => !status || v.status === status);
    const types = (r.query.get('vendor_type') || '').split(',').filter(Boolean);
    const service = r.query.get('service');
    const list = searchFilter(byStatus, r.query, ['name', 'phone', 'owner_name']).filter((v) => (!types.length || types.includes(v.vendor_type)) && (!service || serviceOfVendor(v) === service));
    const typeCounts = counts(byStatus, 'vendor_type');
    return { ...adminList(list.map(adminVendor), r.query), type_counts: Object.entries(typeCounts).map(([code, count]) => ({ code, count })) };
  }],
  ['GET', '/admin/grocery/products', (r) => {
    admin(r);
    ensureModuleData(state);
    const shops = state.vendors.filter((v) => serviceOfVendor(v) === 'grocery');
    const ids = new Set(shops.map((v) => v.id));
    const q = String(r.query.get('search') || '').toLowerCase();
    const status = r.query.get('status');
    const shopId = r.query.get('shop_id');
    const items = (state.moduleData?.products || [])
      .filter((x) => ids.has(x.vendor_id) && (!shopId || x.vendor_id === shopId) && (!status || x.status === status) && (!q || x.name.toLowerCase().includes(q)))
      .map((x) => ({ id: x.id, name: x.name, brand: x.brand || '', shop: { id: x.vendor_id, name: findVendor(x.vendor_id)?.name || '' }, status: x.status, price_rwf: x.price_rwf, step_label: quantityLabel(1, x.unit || 'piece', x.unit_amount || 1), stock_label: x.track_stock ? quantityLabel(x.variants.length ? x.variants.reduce((n, v) => n + v.stock, 0) : x.stock, x.unit || 'piece', x.unit_amount || 1) : 'not tracked', image_url: x.image_url || '', updated_at: x.created_at }));
    return { shops: shops.map((v) => ({ id: v.id, name: v.name })), items };
  }],
  ['PATCH', '/admin/grocery/products/:id', (r, p) => {
    admin(r);
    if (!['archived', 'published'].includes(r.body.status)) fail(400, 'status must be archived or published.', 'VALIDATION_ERROR', { status: 'archived or published' });
    if (r.body.status === 'archived' && !String(r.body.reason || '').trim()) fail(400, 'Say why the product is hidden (the shop sees it).', 'VALIDATION_ERROR', { reason: 'required' });
    const product = (state.moduleData?.products || []).find((x) => x.id === p.id) || fail(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    product.status = r.body.status;
    if (product.status === 'archived') notify(`vendor:${product.vendor_id}`, 'general', `"${product.name}" was hidden by KitchenLink`, r.body.reason);
    return { id: product.id, status: product.status };
  }],
  ['GET', '/admin/vendors/:id', (r, p) => {
    admin(r);
    return { vendor: adminVendor(findVendor(p.id) || fail(404, 'Vendor not found.')) };
  }],
  ['PATCH', '/admin/vendors/:id/status', (r, p) => {
    admin(r);
    const vendor = findVendor(p.id) || fail(404, 'Vendor not found.');
    vendor.status = r.body.status;
    if (vendor.status !== 'approved') vendor.is_open = false;
    return { vendor: adminVendor(vendor), cancelled_orders: 0 };
  }],
  ['PATCH', '/admin/vendors/:id/type', (r, p) => {
    admin(r);
    const vendor = findVendor(p.id) || fail(404, 'Vendor not found.');
    const decision = r.body.decision === 'approve' || r.body.decision === 'reject' ? r.body.decision : null;
    // Like the backend: an administrator only answers the kitchen's own request; any other
    // change is proposed to the kitchen (POST /admin/vendors/:id/consent-requests).
    if (!decision) fail(403, "A kitchen's type changes only with its agreement. Send the kitchen a request instead.", 'CONSENT_REQUIRED');
    if (!vendor.vendor_type_request) fail(409, 'This vendor has no pending type change request.', 'NO_TYPE_REQUEST');
    if (decision === 'approve') {
      vendor.vendor_type = vendor.vendor_type_request.vendor_type;
      closeOutdatedConsent(vendor.id, 'vendor_type', 'The kitchen type changed at its own request.');
    }
    vendor.vendor_type_request = null;
    return { vendor: adminVendor(vendor) };
  }],
  ['POST', '/admin/vendors/:id/documents/review', (r, p) => {
    admin(r);
    return { vendor: { ...adminVendor(findVendor(p.id)), documents_reviewed_at: nowIso() } };
  }],

  ['GET', '/admin/drivers/counts', (r) => {
    admin(r);
    const c = counts(state.drivers, 'verification_status');
    return { total: state.drivers.length, online: state.drivers.filter((d) => d.is_online).length, pending: c.pending || 0, approved: c.approved || 0, suspended: c.suspended || 0, rejected: c.rejected || 0 };
  }],
  ['GET', '/admin/drivers', (r) => {
    admin(r);
    const status = r.query.get('status');
    const online = r.query.get('online');
    const list = searchFilter(state.drivers, r.query, ['name', 'phone'])
      .filter((d) => !status || d.verification_status === status)
      .filter((d) => !online || String(d.is_online) === online);
    return adminList(list.map(adminDriver), r.query);
  }],
  ['GET', '/admin/drivers/:id', (r, p) => {
    admin(r);
    return { driver: adminDriver(findDriver(p.id) || fail(404, 'Delivery worker not found.')) };
  }],
  ['PATCH', '/admin/drivers/:id/status', (r, p) => {
    admin(r);
    const driver = findDriver(p.id) || fail(404, 'Delivery worker not found.');
    driver.verification_status = r.body.status || r.body.verification_status || driver.verification_status;
    if (driver.verification_status !== 'approved') driver.is_online = false;
    return { driver: adminDriver(driver) };
  }],

  ['GET', '/admin/users', (r) => {
    admin(r);
    const role = r.query.get('role');
    const status = r.query.get('status');
    const list = searchFilter(adminUsers(), r.query, ['name', 'identifier', 'secondary'])
      .filter((u) => !role || u.role === role)
      .filter((u) => !status || u.status === status);
    return adminList(list, r.query);
  }],
  ['PATCH', '/admin/users/:id/status', (r, p) => {
    admin(r);
    const status = r.body.status;
    const customer = findCustomer(p.id);
    const vendor = findVendor(p.id);
    const driver = findDriver(p.id);
    if (customer) customer.status = status;
    if (vendor) vendor.status = status === 'suspended' ? 'suspended' : 'approved';
    if (driver) driver.verification_status = status === 'suspended' ? 'suspended' : 'approved';
    return { ok: true };
  }],

  ['GET', '/admin/orders', (r) => {
    admin(r);
    const status = r.query.get('status');
    const fulfillment = r.query.get('fulfillment');
    const q = String(r.query.get('search') || '').toLowerCase();
    const list = state.orders
      .filter((o) => !status || o.status === status)
      .filter((o) => !fulfillment || o.fulfillment === fulfillment)
      .filter((o) => !q || matches(o.order_number, q) || matches(findCustomer(o.customer_id)?.name, q) || matches(findVendor(o.vendor_id)?.name, q));
    return adminList(list.map(adminOrder), r.query);
  }],
  ['GET', '/admin/orders/:id', (r, p) => {
    admin(r);
    const order = findOrder(p.id);
    const d = order.fulfillment === 'delivery' && !['placed', 'confirmed', 'preparing', 'cancelled'].includes(order.status) ? delivery(order) : null;
    return {
      order: adminOrder(order),
      delivery: d,
      dispatch: d
        ? { radius_km: 5, last_broadcast_at: order.ready_at || null, replaced_late: [], offers: order.driver_id ? [{ driver_id: order.driver_id, driver_name: findDriver(order.driver_id)?.name, response: 'accepted' }] : [] }
        : null,
    };
  }],
  ['PATCH', '/admin/orders/:id/status', (r, p) => {
    admin(r);
    const order = findOrder(p.id);
    order.auto = false;
    setStatus(order, r.body.status, r.body.note || 'Changed by an admin');
    return { order: adminOrder(order) };
  }],
  ['POST', '/admin/orders/:id/cancel', (r, p) => {
    admin(r);
    const order = findOrder(p.id);
    order.auto = false;
    order.cancel_reason = r.body.reason || 'Cancelled by KitchenLink support';
    setStatus(order, 'cancelled', order.cancel_reason);
    return { order: adminOrder(order) };
  }],
  ['GET', '/admin/payments/summary', (r) => {
    admin(r);
    const rows = paymentRows();
    const byStatus = Object.entries(counts(rows, 'status')).map(([status, count]) => ({
      status,
      count,
      total_rwf: rows.filter((p) => p.status === status).reduce((sum, p) => sum + p.amount_rwf, 0),
    }));
    const ok = rows.filter((p) => p.status === 'successful');
    return { successful_total_rwf: ok.reduce((sum, p) => sum + p.amount_rwf, 0), successful_count: ok.length, by_status: byStatus };
  }],
  ['GET', '/admin/payments', (r) => {
    admin(r);
    const status = r.query.get('status');
    const method = r.query.get('method');
    return adminList(paymentRows().filter((p) => (!status || p.status === status) && (!method || p.method === method)), r.query);
  }],
  ['GET', '/admin/commissions', (r) => {
    admin(r);
    return {
      items: [
        { id: 'com-1', name: 'Standard commission', scope: 'global', percentage: COMMISSION_PERCENT, fixed_fee_rwf: 0, is_active: true },
        ...(state.commissions || []),
      ],
    };
  }],

  ['GET', '/admin/categories', (r) => {
    admin(r);
    return { items: [...state.categories].sort((a, b) => a.sort_order - b.sort_order) };
  }],
  ['POST', '/admin/categories', (r) => {
    admin(r);
    const category = { id: nextId('cat'), slug: String(r.body.name || '').toLowerCase(), icon_url: '', description: '', is_active: true, ...r.body, sort_order: state.categories.length };
    state.categories.push(category);
    return { category };
  }],
  ['PUT', '/admin/categories/:id', (r, p) => {
    admin(r);
    const category = state.categories.find((c) => c.id === p.id) || fail(404, 'Category not found.');
    Object.assign(category, r.body);
    return { category };
  }],
  ['DELETE', '/admin/categories/:id', (r, p) => {
    admin(r);
    state.categories = state.categories.filter((c) => c.id !== p.id);
    return { ok: true };
  }],
  ['PATCH', '/admin/categories/reorder', (r) => {
    admin(r);
    (r.body.items || []).forEach(({ id, sort_order: order }) => {
      const category = state.categories.find((c) => c.id === id);
      if (category) category.sort_order = order;
    });
    return { ok: true };
  }],
];

/* --------------------------- routes & live maps -------------------------- */

const bearingDeg = (a, b) => (Math.atan2(b.lng - a.lng, b.lat - a.lat) * 180) / Math.PI;
const AVG_SPEED_KMH = 22;

/**
 * A believable road route between two points ({lat, lng}): an L-shaped path
 * through the city, with turn-by-turn steps. Geometry is [lng, lat] pairs.
 */
function routeBetween(a, b) {
  const corner = { lat: a.lat, lng: b.lng };
  const geometry = [];
  const leg = (p, q, n) => {
    for (let i = 0; i < n; i += 1) {
      const t = i / n;
      geometry.push([p.lng + (q.lng - p.lng) * t, p.lat + (q.lat - p.lat) * t]);
    }
  };
  leg(a, corner, 10);
  leg(corner, b, 10);
  geometry.push([b.lng, b.lat]);
  const first = Math.round((distanceKm(a, corner) || 0) * 1000);
  const second = Math.round((distanceKm(corner, b) || 0) * 1000);
  const distance = first + second;
  const turnRight = (b.lat - a.lat) * (b.lng - a.lng) < 0;
  return {
    distance_m: distance,
    duration_s: Math.round((distance / 1000 / AVG_SPEED_KMH) * 3600) + 60,
    geometry,
    source: 'estimate',
    steps: [
      { instruction: 'Head out along the main road', distance_m: first, maneuver: { type: 'depart', location: [a.lng, a.lat] } },
      { instruction: `Turn ${turnRight ? 'right' : 'left'}`, distance_m: second, maneuver: { type: 'turn', modifier: turnRight ? 'right' : 'left', location: [corner.lng, corner.lat] } },
      { instruction: 'You have arrived', distance_m: 0, maneuver: { type: 'arrive', location: [b.lng, b.lat] } },
    ],
  };
}

/** The point a fraction `t` (0–1) along a route's geometry, with its heading. */
function along(route, t) {
  const g = route.geometry;
  const x = Math.min(g.length - 1, Math.max(0, t) * (g.length - 1));
  const i = Math.min(g.length - 2, Math.floor(x));
  const f = x - i;
  const p = { lng: g[i][0] + (g[i + 1][0] - g[i][0]) * f, lat: g[i][1] + (g[i + 1][1] - g[i][1]) * f };
  const next = { lng: g[i + 1][0], lat: g[i + 1][1] };
  return { ...p, heading: Math.round((bearingDeg(p, next) + 360) % 360) };
}

const PHASE_SECONDS = { to_kitchen: 150, to_customer: 240 };

/**
 * Where the delivery worker is right now on a delivery (simulated: they move
 * along the route from when they accepted / picked up), and the route left.
 */
function liveView(order) {
  if (order.fulfillment !== 'delivery' || !ACTIVE_DRIVER.includes(order.status) || !order.delivery_location) {
    return { active: false };
  }
  const vendor = findVendor(order.vendor_id);
  const driver = findDriver(order.driver_id);
  const kitchen = vendorPoint(vendor);
  const drop = { lat: order.delivery_location.latitude, lng: order.delivery_location.longitude };
  const toKitchen = order.status === 'assigned';
  const start = toKitchen ? { lat: kitchen.lat + 0.011, lng: kitchen.lng - 0.009 } : kitchen;
  const target = toKitchen ? kitchen : drop;
  const since = new Date((toKitchen ? order.assigned_at : order.picked_up_at) || order.created_at).getTime();
  const progress = Math.min(0.97, (Date.now() - since) / 1000 / PHASE_SECONDS[toKitchen ? 'to_kitchen' : 'to_customer']);
  const here = along(routeBetween(start, target), progress);
  const remaining = routeBetween(here, target);
  return {
    active: true,
    phase: toKitchen ? 'to_kitchen' : 'to_customer',
    phase_label: toKitchen ? 'Heading to the kitchen' : 'On the way to you',
    kitchen_ready: !['placed', 'confirmed', 'preparing'].includes(order.status),
    driver: driver
      ? {
          id: driver.id,
          name: driver.name,
          phone: driver.phone,
          plate_number: driver.plate_number,
          vehicle_type: driver.vehicle_type,
          rating: driver.rating,
          avatar_url: '',
          location: { latitude: here.lat, longitude: here.lng, heading: here.heading, updated_at: nowIso(), stale: false },
        }
      : null,
    route: {
      distance_m: remaining.distance_m,
      duration_s: remaining.duration_s,
      eta_at: new Date(Date.now() + remaining.duration_s * 1000).toISOString(),
      geometry: remaining.geometry,
      steps: remaining.steps,
    },
    kitchen: { name: vendor.name, latitude: kitchen.lat, longitude: kitchen.lng },
    destination: { address: order.delivery_location.address, latitude: drop.lat, longitude: drop.lng },
  };
}

/* ------------------------------- big events ------------------------------ */

const SERVICE_STYLES = [
  { code: 'buffet', label: 'Buffet' },
  { code: 'plated', label: 'Plated service' },
  { code: 'family_style', label: 'Family style' },
  { code: 'boxed', label: 'Boxed meals' },
  { code: 'drop_off', label: 'Drop-off only' },
];
const styleLabel = (code) => SERVICE_STYLES.find((s) => s.code === code)?.label || code;
const EVENT_MIN_LEAD_HOURS = 48;
const EVENT_BALANCE_HOURS_BEFORE = 24;
const EVENT_DEPOSIT_PERCENT = 50;

function publicPackage(pkg) {
  const tiers = pkg.tiers.filter((t) => t.min_guests > 0 && t.max_guests > 0 && t.price_per_plate_rwf > 0);
  return {
    ...pkg,
    tiers,
    service_style_label: styleLabel(pkg.service_style),
    min_guests: tiers.length ? Math.min(...tiers.map((t) => t.min_guests)) : 0,
    max_guests: tiers.length ? Math.max(...tiers.map((t) => t.max_guests)) : 0,
    from_price_per_plate_rwf: tiers.length ? Math.min(...tiers.map((t) => t.price_per_plate_rwf)) : 0,
  };
}

/** Price one package for a number of guests (null when the guests don't fit). */
function priceEvent(vendor, offer, pkg, guests, fulfillment, venue, deliveryPrice = undefined) {
  const tier = pkg.tiers.find((t) => t.min_guests <= guests && guests <= t.max_guests);
  if (!tier) return null;
  const food = guests * tier.price_per_plate_rwf;
  const km = venue ? distanceKm(vendorPoint(vendor), venue) : null;
  // The platform's automatic price; none while negotiation is needed or no venue is pinned.
  const priced = deliveryPrice === undefined && venue ? priceBigEventDelivery(state, vendor, { latitude: venue.lat, longitude: venue.lng }) : deliveryPrice;
  const delivery = fulfillment === 'pickup' ? 0 : priced?.status === 'automatic' ? priced.fee_rwf : null;
  const total = food + (delivery || 0);
  const deposit = Math.round((total * EVENT_DEPOSIT_PERCENT) / 100);
  return {
    package_id: pkg.id,
    guests,
    price_per_plate_rwf: tier.price_per_plate_rwf,
    food_total_rwf: food,
    delivery_fee_rwf: delivery,
    distance_km: km,
    total_rwf: total,
    pickup_total_rwf: food,
    deposit_percent: EVENT_DEPOSIT_PERCENT,
    deposit_rwf: deposit,
    balance_rwf: total - deposit,
    min_lead_hours: EVENT_MIN_LEAD_HOURS,
    balance_due_hours_before: EVENT_BALANCE_HOURS_BEFORE,
  };
}

const eventOffer = (vendorId) => {
  const offer = state.eventPackages[vendorId];
  return offer?.enabled && offer.packages.some((p) => p.enabled) ? offer : null;
};

/** GET /home/vendors?events=1&guests=N: kitchens with a package that fits. */
function eventVendors(query, from) {
  const guests = Number(query.get('guests')) || 0;
  const pickup = query.get('pickup') === '1';
  return visibleVendors()
    .filter((vendor) => serviceOfVendor(vendor) === 'food')
    .map((vendor) => {
      const offer = eventOffer(vendor.id);
      if (!offer) return null;
      const packages = offer.packages
        .filter((pkg) => pkg.enabled)
        .map((pkg) => ({ ...publicPackage(pkg), quote: guests ? priceEvent(vendor, offer, pkg, guests, pickup ? 'pickup' : 'delivery', from) : null }))
        .filter((pkg) => !guests || pkg.quote);
      if (!packages.length) return null;
      return {
        ...publicVendor(vendor, from),
        nationwide: nationwideInfo(vendor).enabled,
        event: { packages, delivery_fee_ranges: offer.delivery_fee_ranges, delivery_details: offer.delivery_details },
      };
    })
    .filter(Boolean)
    .sort((a, b) => (from ? a.distance_km - b.distance_km : b.rating - a.rating));
}

function eventQuote(body) {
  const vendor = findVendor(body.vendor_id);
  if (!vendor || vendor.status !== 'approved') fail(404, 'This kitchen is not on KitchenLink.');
  const offer = eventOffer(vendor.id) || fail(404, `${vendor.name} doesn't take big events yet.`);
  const enabled = offer.packages.filter((p) => p.enabled);
  let guests = Number(body.guests) || 0;
  const pkg =
    enabled.find((p) => p.id === body.package_id) ||
    enabled.find((p) => p.tiers.some((t) => t.min_guests <= guests && guests <= t.max_guests)) ||
    enabled[0];
  const range = publicPackage(pkg);
  // No guest count yet: price the smallest event so the page can show the offer.
  if (guests < 1) guests = range.min_guests;
  const venue = body.delivery_location?.latitude != null
    ? { lat: body.delivery_location.latitude, lng: body.delivery_location.longitude }
    : null;
  const pickup = body.fulfillment === 'pickup';
  // Big-event delivery is priced by the platform (or agreed in a special delivery).
  const delivery = pickup ? null : venue ? priceBigEventDelivery(state, vendor, { latitude: venue.lat, longitude: venue.lng }) : pendingDelivery(state, vendor);
  const quote = priceEvent(vendor, offer, pkg, guests, body.fulfillment, venue, delivery);
  if (!quote) fail(400, `"${pkg.name}" is for ${range.min_guests}–${range.max_guests} guests.`, 'GUESTS_OUT_OF_RANGE');
  return {
    delivery,
    vendor: { id: vendor.id, name: vendor.name, address: vendor.address, neighborhood: vendor.neighborhood },
    offer: {
      package: range,
      packages: enabled.map(publicPackage).map(({ id, name, min_guests: min, max_guests: max, from_price_per_plate_rwf: from }) => ({
        id, name, min_guests: min, max_guests: max, from_price_per_plate_rwf: from,
      })),
      delivery_details: offer.delivery_details,
      delivers: pendingDelivery(state, vendor).status !== 'unavailable',
    },
    quote,
  };
}

function createEventOrder(customer, body) {
  const agreement = body.fulfillment !== 'pickup' && body.special_delivery_request_id
    ? agreementFor(state, customer.id, body.special_delivery_request_id, body.vendor_id, fail)
    : null;
  // With an agreement the venue and fee are the agreed ones.
  const { vendor, offer, quote, delivery } = eventQuote(agreement ? { ...body, delivery_location: undefined } : body);
  if (agreement) {
    quote.delivery_fee_rwf = agreement.agreed_fee_rwf;
    quote.total_rwf = quote.food_total_rwf + agreement.agreed_fee_rwf;
    quote.deposit_rwf = Math.round((quote.total_rwf * EVENT_DEPOSIT_PERCENT) / 100);
    quote.balance_rwf = quote.total_rwf - quote.deposit_rwf;
    body = { ...body, delivery_location: { ...agreement.delivery_location } };
  } else if (body.fulfillment !== 'pickup') {
    if (delivery?.status === 'unavailable') fail(409, delivery.message, 'BIG_EVENT_DELIVERY_UNAVAILABLE');
    if (delivery?.status === 'negotiation_required') fail(409, delivery.message, 'SPECIAL_DELIVERY_REQUIRED', { reasons: delivery.reasons, reason_messages: delivery.reason_messages });
    if (delivery?.status !== 'automatic') fail(400, 'Pin the event venue on the map first.', 'VALIDATION_ERROR');
  }
  const eventAt = new Date(body.event_at);
  if (Number.isNaN(eventAt.getTime()) || eventAt.getTime() < Date.now() + (EVENT_MIN_LEAD_HOURS - 1) * 3600_000) {
    fail(400, `Big events must be booked at least ${EVENT_MIN_LEAD_HOURS / 24} days ahead.`);
  }
  const pkg = offer.package;
  const pickup = body.fulfillment === 'pickup';
  const drop = body.delivery_location || {};
  const seq = state.nextId + 1;
  const order = {
    id: nextId('ord'),
    order_number: `KL-${30000 + seq}`,
    created_at: nowIso(),
    status: 'placed',
    auto: false,
    customer_id: customer.id,
    vendor_id: vendor.id,
    driver_id: null,
    items: [{ menu_item_id: pkg.id, name: `${pkg.name} (per guest)`, price_rwf: quote.price_per_plate_rwf, quantity: quote.guests, image_url: '' }],
    subtotal_rwf: quote.food_total_rwf,
    delivery_fee_rwf: quote.delivery_fee_rwf || 0,
    total_rwf: quote.total_rwf,
    payment_method: body.payment_method || 'mobile_money',
    payment_status: 'partially_paid',
    // The kitchen brings event food itself.
    fulfillment: pickup ? 'pickup' : 'vendor_delivery',
    order_type: 'scheduled',
    scheduled_for: eventAt.toISOString(),
    special_text: body.note || '',
    delivery_location: pickup ? null : { address: drop.address || '', neighborhood: '', note: body.note || '', latitude: drop.latitude, longitude: drop.longitude },
    pickup_code: String(100000 + Math.floor(Math.random() * 900000)),
    delivery_code: String(100000 + Math.floor(Math.random() * 900000)),
    cancel_reason: '',
    history: [{ status: 'placed', at: nowIso() }],
    rejected_by: [],
    event: {
      guests: quote.guests,
      package_id: pkg.id,
      package_name: pkg.name,
      portion: pkg.portion,
      menu: pkg.menu,
      service_style: pkg.service_style,
      service_style_label: pkg.service_style_label,
      service_details: pkg.service_details,
      event_at: eventAt.toISOString(),
    },
    deposit: {
      deposit_rwf: quote.deposit_rwf,
      balance_rwf: quote.balance_rwf,
      amount_paid_rwf: quote.deposit_rwf,
      balance_due_at: new Date(eventAt.getTime() - EVENT_BALANCE_HOURS_BEFORE * 3600_000).toISOString(),
      balance_paid_at: null,
    },
  };
  state.orders.unshift(order);
  if (agreement) useAgreement(state, agreement, order.id);
  notify(`vendor:${vendor.id}`, 'new_order', 'New big-event booking', `${customer.name} booked "${pkg.name}" for ${quote.guests} guests.`);
  return customerOrder(order);
}

const eventPackageOptions = {
  limits: { packages: 5, tiers: 6, delivery_fee_rwf: [0, 200000] },
  service_styles: SERVICE_STYLES,
};

function savedEventPackage(vendorId) {
  const offer = state.eventPackages[vendorId] || { enabled: false, packages: [], delivery_fee_ranges: [], delivery_details: '' };
  return { event_package: offer, options: eventPackageOptions };
}

/* ------------------------------ kitchen consent ----------------------------- */
// Mirror of the backend's vendorConsentService: an administrator proposes a type or
// invites to nationwide events, the kitchen accepts or rejects; nothing changes before.

const CONSENT_EXPIRY_DAYS = 14;
const consentRequests = () => (state.consentRequests ||= []);

/** Like the backend's nationwideFor: on only with the kitchen's consent, or flagged legacy. */
function nationwideInfo(vendor) {
  const saved = state.nationwide[vendor.id] || {};
  const byType = vendor.vendor_type === 'caterer';
  const legacyOn = saved.enabled ?? byType;
  const status = saved.consent?.status || (legacyOn ? 'legacy_unconfirmed' : 'not_given');
  const source = status === 'opted_in' || status === 'opted_out' ? 'vendor' : status === 'legacy_unconfirmed' ? (saved.enabled != null ? 'admin' : 'type') : 'none';
  return {
    enabled: status === 'opted_in' || status === 'legacy_unconfirmed',
    source,
    by_type: byType,
    consent: {
      status,
      needs_review: status === 'legacy_unconfirmed',
      at: saved.consent?.at || null,
      by: saved.consent?.by || null,
      request_id: saved.consent?.request_id || null,
    },
  };
}

function setNationwideConsent(vendor, status, by, requestId = null) {
  const current = state.nationwide[vendor.id] || {};
  state.nationwide[vendor.id] = { ...current, consent: { status, at: nowIso(), by: by ? { type: by.type, name: by.name } : null, request_id: requestId } };
}

const consentLabel = (kind, value) => (kind === 'vendor_type' ? vendorTypeLabel(value) : value ? 'Taking part' : 'Not taking part');
const consentEvent = (action, by, note = '') => ({ action, at: nowIso(), by, note });

function expireConsentRequests() {
  const now = Date.now();
  consentRequests().forEach((req) => {
    if (req.status === 'pending' && req.expires_at && new Date(req.expires_at).getTime() <= now) {
      Object.assign(req, { status: 'expired', closed_reason: 'time_limit', result: { from: null, to: null } });
      req.events.push(consentEvent('expired', { type: 'system', name: 'KitchenLink' }));
    }
  });
}

function closeOutdatedConsent(vendorId, kind, note) {
  consentRequests()
    .filter((req) => req.vendor_id === vendorId && req.kind === kind && req.status === 'pending')
    .forEach((req) => {
      Object.assign(req, { status: 'expired', closed_reason: 'outdated', result: { from: null, to: null } });
      req.events.push(consentEvent('outdated', { type: 'system', name: 'KitchenLink' }, note));
    });
}

function consentView(req, { forAdmin = false } = {}) {
  return {
    ...req,
    ...(forAdmin ? { vendor_name: findVendor(req.vendor_id)?.name || '' } : {}),
    current_label: consentLabel(req.kind, req.current_value),
    proposed_label: consentLabel(req.kind, req.proposed_value),
    result: req.status === 'pending' ? null : req.result,
  };
}

const kitchenActor = (vendor) => ({ type: 'vendor', name: vendor.owner_name || vendor.name || 'Kitchen' });

function adminConsentList(query) {
  expireConsentRequests();
  let rows = consentRequests();
  const status = query.get('status');
  const kind = query.get('kind');
  const vendorId = query.get('vendor_id');
  if (status) rows = rows.filter((req) => req.status === status);
  if (kind) rows = rows.filter((req) => req.kind === kind);
  if (vendorId) rows = rows.filter((req) => req.vendor_id === vendorId);
  rows = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { page, limit, total, slice } = paginate(rows, query, 30);
  const needsReview = state.vendors
    .filter((v) => nationwideInfo(v).consent.needs_review)
    .map((v) => ({ vendor_id: v.id, name: v.name, vendor_type: v.vendor_type, source: nationwideInfo(v).source }));
  return { requests: slice.map((req) => consentView(req, { forAdmin: true })), needs_review: needsReview, meta: { page, limit, total } };
}

function proposeConsent(r, vendor) {
  const who = admin(r);
  const kind = r.body.kind;
  if (kind !== 'vendor_type' && kind !== 'nationwide') fail(400, 'kind must be vendor_type or nationwide.', 'VALIDATION_ERROR', { kind: 'expected one of: vendor_type, nationwide' });
  const reason = String(r.body.reason || '').trim();
  if (reason.length > 300) fail(400, 'The reason is too long.', 'VALIDATION_ERROR', { reason: 'at most 300 characters' });
  const days = r.body.expires_in_days == null ? CONSENT_EXPIRY_DAYS : Number(r.body.expires_in_days);
  if (!Number.isInteger(days) || days < 1 || days > 30) fail(400, 'Choose between 1 and 30 days.', 'VALIDATION_ERROR', { expires_in_days: 'between 1 and 30' });
  expireConsentRequests();
  let current;
  let proposed;
  if (kind === 'vendor_type') {
    proposed = r.body.proposed_value;
    if (!ALL_SELLER_TYPES.some((t) => t.code === proposed)) fail(400, 'Choose a vendor type.', 'VALIDATION_ERROR', { proposed_value: 'unknown vendor type' });
    if (proposed === vendor.vendor_type) fail(400, 'The kitchen already has this type.', 'VALIDATION_ERROR', { proposed_value: 'same as the current type' });
    if (serviceOfType(proposed) !== serviceOfVendor(vendor)) fail(400, 'A kitchen and a shop cannot switch into each other.', 'VALIDATION_ERROR', { proposed_value: 'different service' });
    if (vendor.vendor_type_request) fail(409, 'The kitchen has asked for a type change itself. Approve or decline it first.', 'TYPE_REQUEST_PENDING');
    current = vendor.vendor_type;
  } else {
    if (r.body.proposed_value !== true) fail(400, 'An invitation can only ask the kitchen to take part.', 'VALIDATION_ERROR', { proposed_value: 'must be true' });
    const info = nationwideInfo(vendor);
    if (info.consent.status === 'opted_in') fail(409, 'This kitchen already takes part in nationwide events.', 'ALREADY_OPTED_IN');
    current = info.enabled;
    proposed = true;
  }
  if (consentRequests().some((req) => req.vendor_id === vendor.id && req.kind === kind && req.status === 'pending')) {
    fail(409, 'A request is already waiting for this kitchen. Withdraw it first.', 'CONSENT_REQUEST_PENDING');
  }
  const by = { type: 'admin', id: who.id || '', name: who.name || 'KitchenLink' };
  const req = {
    id: nextId('consent'),
    vendor_id: vendor.id,
    kind,
    origin: 'admin',
    current_value: current,
    proposed_value: proposed,
    reason,
    requested_by: by,
    created_at: nowIso(),
    expires_at: new Date(Date.now() + days * 86400000).toISOString(),
    status: 'pending',
    closed_reason: null,
    responded_at: null,
    responded_by: null,
    response_note: '',
    result: null,
    events: [consentEvent('created', by, reason)],
  };
  consentRequests().unshift(req);
  notify(
    `vendor:${vendor.id}`,
    'account_update',
    kind === 'vendor_type' ? 'KitchenLink suggests a new vendor type' : 'Invitation to nationwide events',
    kind === 'vendor_type' ? `Change to ${vendorTypeLabel(proposed)}? Nothing changes unless you accept.` : 'Taking part is optional. Nothing changes unless you accept.',
  );
  return { request: consentView(req, { forAdmin: true }) };
}

function respondConsent(r, p, decision) {
  const vendor = me.vendor(r);
  expireConsentRequests();
  const req = consentRequests().find((x) => x.id === p.id && x.vendor_id === vendor.id) || fail(404, 'This request was not found.', 'CONSENT_REQUEST_NOT_FOUND');
  if (req.status !== 'pending') {
    if (req.closed_reason === 'outdated') fail(409, 'This request no longer matches your kitchen and was closed.', 'CONSENT_REQUEST_OUTDATED');
    if (req.status === 'expired') fail(409, 'This request has expired.', 'CONSENT_REQUEST_EXPIRED');
    fail(409, 'This request has already been answered or withdrawn.', 'CONSENT_REQUEST_CLOSED');
  }
  if (req.kind === 'vendor_type' && decision === 'accept' && vendor.vendor_type !== req.current_value) {
    closeOutdatedConsent(vendor.id, 'vendor_type', 'The kitchen type changed since the request.');
    fail(409, 'This request no longer matches your kitchen and was closed.', 'CONSENT_REQUEST_OUTDATED');
  }
  const note = String(r.body.note || '').trim().slice(0, 300);
  const by = kitchenActor(vendor);
  const accepted = decision === 'accept';
  Object.assign(req, {
    status: accepted ? 'accepted' : 'rejected',
    responded_at: nowIso(),
    responded_by: by,
    response_note: note,
    result: accepted ? { from: req.current_value, to: req.proposed_value } : { from: req.current_value, to: req.current_value },
  });
  req.events.push(consentEvent(accepted ? 'accepted' : 'rejected', by, note));
  if (req.kind === 'vendor_type' && accepted) vendor.vendor_type = req.proposed_value;
  if (req.kind === 'nationwide') {
    const wasLegacy = nationwideInfo(vendor).consent.status === 'legacy_unconfirmed';
    if (accepted) setNationwideConsent(vendor, 'opted_in', by, req.id);
    else if (wasLegacy) setNationwideConsent(vendor, 'opted_out', by, req.id);
  }
  notify('admin', 'vendor_consent', accepted ? `${vendor.name} accepted a request` : `${vendor.name} rejected a request`, `${consentLabel(req.kind, req.current_value)} → ${consentLabel(req.kind, req.proposed_value)}`);
  return { request: consentView(req), vendor_type: vendor.vendor_type, nationwide: nationwideInfo(vendor) };
}

function nationwideView(vendor) {
  const saved = state.nationwide[vendor.id] || {};
  const info = nationwideInfo(vendor);
  return {
    nationwide: {
      ...info,
      platform_delivery_max_km: state.settings.dispatch.platform_delivery_max_km,
      travel_base_fee_rwf: saved.travel_base_fee_rwf ?? 0,
      travel_per_km_rwf: saved.travel_per_km_rwf ?? 0,
      ranges: { base_fee_rwf: [0, 50000], per_km_rwf: [0, 2000] },
    },
  };
}

const extraCustomerRoutes = [
  // Changing the phone number or verifying an email: a code, then the code back.
  ['POST', '/auth/me/phone/send-code', (r) => {
    const customer = me.customer(r);
    const phone = String(r.body?.phone_number || '').trim();
    if (!/^\+?\d{9,15}$/.test(phone.replace(/\s/g, ''))) fail(400, 'Enter a valid phone number.', 'VALIDATION_ERROR', { phone_number: 'invalid' });
    if (phone === customer.phone_number) fail(409, 'This is already your phone number.', 'PHONE_UNCHANGED');
    customer.pending_phone_number = phone;
    return { pending_phone_number: phone, channel: 'sms', identifier_type: 'phone', sent_to: phone, expires_in_seconds: 300, resend_after_seconds: 30, dev_otp: DEMO_OTP };
  }],
  ['POST', '/auth/me/phone/verify', (r) => {
    const customer = me.customer(r);
    if (!customer.pending_phone_number) fail(400, 'Ask for a code first.', 'NO_PENDING_CHANGE');
    checkOtp(r.body?.code);
    customer.phone_number = customer.pending_phone_number;
    delete customer.pending_phone_number;
    return { customer };
  }],
  ['POST', '/auth/me/email/send-code', (r) => {
    const customer = me.customer(r);
    const email = String(r.body?.email || customer.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.', 'VALIDATION_ERROR', { email: 'invalid' });
    customer.pending_email = email;
    return { pending_email: email, channel: 'email', identifier_type: 'email', sent_to: email, expires_in_seconds: 300, resend_after_seconds: 30 };
  }],
  ['POST', '/auth/me/email/verify', (r) => {
    const customer = me.customer(r);
    if (!customer.pending_email) fail(400, 'Ask for a code first.', 'NO_PENDING_CHANGE');
    checkOtp(r.body?.code);
    customer.email = customer.pending_email;
    customer.email_verified = true;
    delete customer.pending_email;
    return { customer, verified_email: customer.email };
  }],
  // "Delete my account": the demo forgets the customer and signs them out.
  ['POST', '/auth/me/delete', (r) => {
    const customer = me.customer(r);
    if (String(r.body?.confirm || '').trim().toUpperCase() !== 'DELETE') fail(400, 'Type DELETE to confirm. This cannot be undone.', 'VALIDATION_ERROR', { confirm: 'expected "DELETE"' });
    Object.assign(customer, { name: 'Erased customer', phone: '', email: '', addresses: [], erased_at: new Date().toISOString() });
    return { deleted: true, deleted_at: customer.erased_at };
  }],
  // Mobile money is confirmed at once in the demo, so a check just returns the order.
  ['POST', '/orders/:id/payment/check', (r, p) => customerOrder(customerOwned(r, p.id))],
  ['GET', '/geo/route', (r) => {
    const q = r.query;
    return routeBetween({ lat: Number(q.get('from_lat')), lng: Number(q.get('from_lng')) }, { lat: Number(q.get('to_lat')), lng: Number(q.get('to_lng')) });
  }],
  ['GET', '/orders/:id/live', (r, p) => liveView(customerOwned(r, p.id))],
  ['POST', '/orders/event-quote', (r) => eventQuote(r.body)],
  ['POST', '/orders/event-checkout', (r) => createEventOrder(me.customer(r), r.body)],
  ['POST', '/orders/:id/pay-balance', (r, p) => {
    const order = customerOwned(r, p.id);
    if (!order.deposit || order.deposit.balance_paid_at) fail(400, 'Nothing is left to pay on this order.');
    order.deposit.amount_paid_rwf = order.total_rwf;
    order.deposit.balance_paid_at = nowIso();
    order.payment_status = 'paid';
    return customerOrder(order);
  }],
  ['POST', '/orders/:id/switch-to-delivery/quote', (r, p) => {
    const order = customerOwned(r, p.id);
    if (order.fulfillment !== 'pickup' || !['placed', 'confirmed', 'preparing', 'ready'].includes(order.status)) {
      fail(400, 'This order can no longer be switched to delivery.');
    }
    const drop = r.body.delivery_location || {};
    const km = distanceKm(vendorPoint(findVendor(order.vendor_id)), { lat: drop.latitude ?? KIGALI.lat, lng: drop.longitude ?? KIGALI.lng });
    const fee = feeForKm(km);
    return { delivery_fee_rwf: fee, distance_km: km, new_total_rwf: order.total_rwf + fee, pay_now_rwf: fee };
  }],
  ['POST', '/orders/:id/switch-to-delivery', (r, p) => {
    const order = customerOwned(r, p.id);
    if (order.fulfillment !== 'pickup' || !['placed', 'confirmed', 'preparing', 'ready'].includes(order.status)) {
      fail(400, 'This order can no longer be switched to delivery.');
    }
    const drop = r.body.delivery_location || {};
    const point = { lat: drop.latitude ?? KIGALI.lat, lng: drop.longitude ?? KIGALI.lng };
    const fee = feeForKm(distanceKm(vendorPoint(findVendor(order.vendor_id)), point));
    order.fulfillment = 'delivery';
    order.delivery_fee_rwf = fee;
    order.total_rwf += fee;
    order.delivery_location = { address: drop.address || 'Kigali', neighborhood: drop.neighborhood || '', note: drop.note || '', latitude: point.lat, longitude: point.lng };
    order.history.push({ status: order.status, at: nowIso(), note: 'Switched from pick-up to delivery' });
    return customerOrder(order);
  }],
  ['PUT', '/orders/:id/refund-destination', (r, p) => {
    const order = customerOwned(r, p.id);
    const refund = state.refunds.find((rf) => rf.order_id === order.id) || fail(404, 'This order has no refund.');
    if (refund.status === 'completed') fail(400, 'This refund was already sent.');
    refund.destination = { type: 'mobile_money', label: `Mobile Money · ${r.body.phone}`, phone: r.body.phone };
    if (refund.status === 'failed') refund.status = 'pending';
    return { refund: refundView(refund), order: customerOrder(order) };
  }],
  ['POST', '/wishlist/:id/move-to-cart', (r, p) => {
    const customer = me.customer(r);
    const item = findItem(p.id) || fail(404, 'That dish is no longer on the menu.');
    const cart = state.carts[customer.id] || { vendor_id: null, items: [] };
    const lines = cart.vendor_id === item.vendor_id ? [...cart.items] : [];
    const line = lines.find((l) => l.menu_item_id === item.id);
    if (line) line.quantity += Number(r.body.quantity) || 1;
    else lines.push({ menu_item_id: item.id, quantity: Number(r.body.quantity) || 1 });
    state.wishlists[customer.id] = (state.wishlists[customer.id] || []).filter((e) => e.menu_item_id !== item.id);
    return { cart: setCartLines(customer.id, lines), wishlist: wishlistView(customer.id) };
  }],
];

const extraVendorRoutes = [
  ['GET', '/vendor/menu/categories', (r) => {
    me.vendor(r);
    return { categories: state.categories.map((c) => ({ id: c.id, name: c.name, icon_url: c.icon_url || null, vendor_types: c.vendor_types || [], created_by_vendor_id: c.created_by_vendor_id || null })) };
  }],
  // The demo kitchen has no customer records (the list is empty).
  ['GET', '/vendor/customers/:id', (r) => {
    me.vendor(r);
    fail(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND');
  }],
  // Demo tables have nobody seated, so no seat owes anything.
  ['GET', '/vendor/tables/:id/seat-balances', (r, p) => {
    me.vendor(r);
    return { table_id: p.id, table_session_id: null, seats: [] };
  }],
  ['GET', '/vendor/event-package', (r) => savedEventPackage(me.vendor(r).id)],
  ['PUT', '/vendor/event-package', (r) => {
    const vendor = me.vendor(r);
    const b = r.body || {};
    (b.packages || []).forEach((pkg) => {
      if (!String(pkg.name || '').trim()) fail(400, 'Give every package a name.');
    });
    state.eventPackages[vendor.id] = {
      enabled: Boolean(b.enabled),
      delivery_details: b.delivery_details || '',
      delivery_fee_ranges: b.delivery_fee_ranges || [],
      packages: (b.packages || []).map((pkg) => ({ ...pkg, id: pkg.id || nextId('pkg'), menu: pkg.menu || [], tiers: pkg.tiers || [] })),
    };
    return savedEventPackage(vendor.id);
  }],
  ['GET', '/vendor/nationwide', (r) => nationwideView(me.vendor(r))],
  ['POST', '/vendor/nationwide/withdraw', (r) => {
    const vendor = me.vendor(r);
    if (!nationwideInfo(vendor).enabled) fail(409, 'Your kitchen is not taking part in nationwide events.', 'NOT_PARTICIPATING');
    const by = kitchenActor(vendor);
    const note = String(r.body.note || '').trim().slice(0, 300);
    const record = {
      id: nextId('consent'), vendor_id: vendor.id, kind: 'nationwide', origin: 'vendor',
      current_value: true, proposed_value: false, reason: note, requested_by: by,
      created_at: nowIso(), expires_at: null, status: 'withdrawn', closed_reason: 'consent_withdrawn',
      responded_at: nowIso(), responded_by: by, response_note: note, result: { from: true, to: false },
      events: [consentEvent('consent_withdrawn', by, note)],
    };
    consentRequests().unshift(record);
    setNationwideConsent(vendor, 'opted_out', by, record.id);
    closeOutdatedConsent(vendor.id, 'nationwide', 'The kitchen stopped taking part.');
    notify('admin', 'vendor_consent', `${vendor.name} stopped taking nationwide orders`, 'Existing orders are kept.');
    return { request: consentView(record), nationwide: nationwideInfo(vendor) };
  }],
  ['GET', '/vendor/consent-requests', (r) => {
    const vendor = me.vendor(r);
    expireConsentRequests();
    const kind = r.query.get('kind');
    const items = consentRequests()
      .filter((req) => req.vendor_id === vendor.id && (!kind || req.kind === kind))
      .slice(0, 50)
      .map((req) => consentView(req));
    return { pending: items.filter((req) => req.status === 'pending'), history: items.filter((req) => req.status !== 'pending') };
  }],
  ['POST', '/vendor/consent-requests/:id/accept', (r, p) => respondConsent(r, p, 'accept')],
  ['POST', '/vendor/consent-requests/:id/reject', (r, p) => respondConsent(r, p, 'reject')],
  ['PUT', '/vendor/nationwide', (r) => {
    const vendor = me.vendor(r);
    // Only the travel fees: taking part changes through consent (accept, or withdraw below).
    const current = state.nationwide[vendor.id] || {};
    state.nationwide[vendor.id] = {
      ...current,
      travel_base_fee_rwf: Number(r.body.travel_base_fee_rwf) || 0,
      travel_per_km_rwf: Number(r.body.travel_per_km_rwf) || 0,
    };
    return nationwideView(vendor);
  }],
];

const extraDriverRoutes = [
  ['GET', '/driver/deliveries/:id/navigation', (r, p) => {
    const { driver, order } = driverOwned(r, p.id);
    if (order.driver_id !== driver.id) return { active: false };
    const live = liveView(order);
    if (!live.active) return live;
    return { active: true, phase: live.phase, route: live.route, driver: { location: live.driver?.location } };
  }],
];

/* ------------------------------ admin: extras ---------------------------- */

const PERMISSION_CATEGORIES = [
  { id: 'orders', label: 'Orders & deliveries' },
  { id: 'people', label: 'Kitchens, delivery workers & customers' },
  { id: 'money', label: 'Payments, payouts & refunds' },
  { id: 'support', label: 'Support' },
  { id: 'platform', label: 'Platform settings' },
];
const PERMISSIONS = [
  ['orders:read', 'See orders', 'orders'], ['orders:write', 'Change and cancel orders', 'orders'],
  ['deliveries:read', 'See deliveries', 'orders'], ['deliveries:write', 'Reassign deliveries, delivery rules', 'orders'],
  ['vendors:read', 'See kitchens', 'people'], ['vendors:write', 'Approve and suspend kitchens', 'people'],
  ['drivers:read', 'See delivery workers', 'people'], ['drivers:write', 'Approve and suspend delivery workers', 'people'],
  ['users:read', 'See customers', 'people'], ['users:write', 'Suspend and erase customers', 'people'],
  ['payments:read', 'See payments', 'money'], ['payouts:write', 'Pay out withdrawals', 'money'], ['refunds:write', 'Send refunds', 'money'],
  ['complaints:write', 'Handle complaints', 'support'], ['chats:read', 'Read customer–kitchen chats', 'support'],
  ['neighbour:read', 'See My Neighbour reports', 'support'], ['neighbour:write', 'Handle My Neighbour reports', 'support'],
  ['categories:write', 'Edit food categories', 'platform'], ['settings:write', 'Change fees and settings', 'platform'],
].map(([id, label, category]) => ({ id, label, category }));
const ROLES = [
  { id: 'super_admin', label: 'Owner', description: 'Everything, including the platform wallet and the team.', permissions: PERMISSIONS.map((p) => p.id) },
  { id: 'operations', label: 'Operations', description: 'Orders, deliveries, kitchens and delivery workers.', permissions: ['orders:read', 'orders:write', 'deliveries:read', 'deliveries:write', 'vendors:read', 'vendors:write', 'drivers:read', 'drivers:write', 'categories:write'] },
  { id: 'support', label: 'Support', description: 'Customers, complaints and chats.', permissions: ['orders:read', 'deliveries:read', 'vendors:read', 'drivers:read', 'users:read', 'users:write', 'complaints:write', 'chats:read', 'neighbour:read', 'neighbour:write'] },
  { id: 'finance', label: 'Finance', description: 'Payments, payouts, refunds and the books.', permissions: ['orders:read', 'payments:read', 'payouts:write', 'refunds:write', 'vendors:read', 'drivers:read'] },
];
const roleOf = (id) => ROLES.find((r) => r.id === id) || ROLES[0];

function adminProfile() {
  const owner = state.team.find((m) => m.id === DEMO_IDS.admin);
  return {
    ...owner,
    role_label: roleOf(owner.role).label,
    permissions: roleOf(owner.role).permissions,
    is_active: true,
    two_factor_enabled: state.admin2fa,
    uses_default_password: false,
  };
}

/** SMS codes for admin actions: in the demo the code is always DEMO_OTP. */
function checkCode(code) {
  if (code != null && code !== '' && String(code).trim() !== DEMO_OTP) {
    fail(400, `Wrong code. In demo mode the code is ${DEMO_OTP}.`, 'OTP_INVALID');
  }
}
const codeSent = () => ({ sent_to: '+250 78• ••• 001', dev_otp: DEMO_OTP });

const teamView = (m) => ({ ...m, role_label: roleOf(m.role).label });
const findMember = (id) => state.team.find((m) => m.id === id) || fail(404, 'Team member not found.');
const inviteUrl = (member) =>
  `${typeof window === 'undefined' ? '' : window.location.origin}/admin-invite?token=demo-invite-${member.id}`;

/* Payouts: the kitchens' and delivery workers' withdrawals. */
function payoutRow(w) {
  const [type, id] = w.owner.split(':');
  const payee = type === 'vendor' ? findVendor(id) : findDriver(id);
  return { ...w, payee_type: type, payee_id: id, payee_name: payee?.name || '' };
}
const payoutRows = () => state.withdrawals.filter((w) => /^(vendor|driver):/.test(w.owner)).map(payoutRow);

const byStatus = (rows, amount) =>
  Object.entries(counts(rows, 'status')).map(([status, count]) => ({
    status,
    count,
    total_rwf: rows.filter((row) => row.status === status).reduce((sum, row) => sum + amount(row), 0),
  }));

function vendorBalanceRow(vendor) {
  const totals = vendorTotals(vendor);
  return {
    id: vendor.id,
    name: vendor.name,
    neighborhood: vendor.neighborhood,
    available_balance_rwf: totals.net - withdrawnBy(`vendor:${vendor.id}`),
    total_sales_rwf: totals.sales,
    estimated_commission_rwf: totals.sales - totals.net,
  };
}

/* The platform's books: everything customers paid, and where it sits now. */
function computeBooks() {
  const opening = state.owner.opening;
  let collected = 0;
  let held = 0;
  let vendorEarned = 0;
  let driverEarned = 0;
  let commission = 0;
  let refundsPaid = 0;
  let refundsOwed = 0;
  const ledger = [];
  const entry = (type, direction, amount, at, extra = {}) =>
    amount > 0 && ledger.push({ id: `tx-${ledger.length + 1}`, type, direction, amount_rwf: amount, created_at: at, reference: '', ...extra });

  state.orders.forEach((o) => {
    const paid = o.status === 'delivered' ? o.total_rwf : o.deposit ? o.deposit.amount_paid_rwf : ['paid', 'refunded'].includes(o.payment_status) ? o.total_rwf : 0;
    if (!paid) return;
    collected += paid;
    entry('order_payment', 'credit', paid, o.created_at, { order_number: o.order_number, description: `Payment for ${o.order_number}` });
    if (o.status === 'delivered') {
      const { commission: c, payout } = moneySplit(o);
      const rider = o.driver_id ? Math.round((o.delivery_fee_rwf * DRIVER_SHARE_PERCENT) / 100) : 0;
      vendorEarned += payout;
      driverEarned += rider;
      commission += c + (o.delivery_fee_rwf - rider);
      const at = o.completed_at || o.created_at;
      entry('vendor_earning', 'debit', payout, at, { order_number: o.order_number, description: `${findVendor(o.vendor_id)?.name} earned` });
      entry('driver_earning', 'debit', rider, at, { order_number: o.order_number, description: 'Delivery worker earned' });
      entry('commission', 'credit', c + (o.delivery_fee_rwf - rider), at, { order_number: o.order_number, description: 'Commission and delivery margin' });
    } else if (o.status === 'cancelled') {
      const refund = state.refunds.find((rf) => rf.order_id === o.id);
      if (refund?.status === 'completed') {
        refundsPaid += refundAmount(refund);
        entry('refund', 'debit', refundAmount(refund), refund.completed_at, { order_number: o.order_number, reference: refund.reference, description: 'Refund sent to the customer' });
      } else refundsOwed += paid;
    } else held += paid;
  });

  const done = (owner) => state.withdrawals.filter((w) => w.owner.startsWith(owner) && w.status === 'completed');
  const vendorOut = done('vendor:').reduce((s, w) => s + w.amount_rwf, 0);
  const driverOut = done('driver:').reduce((s, w) => s + w.amount_rwf, 0);
  [...done('vendor:'), ...done('driver:')].forEach((w) =>
    entry('withdrawal', 'debit', w.amount_rwf, w.created_at, { reference: w.reference, description: `Withdrawal to ${payoutRow(w).payee_name}` }));
  const ownerDone = state.owner.withdrawals.filter((w) => w.status === 'completed');
  const ownerOut = ownerDone.reduce((s, w) => s + w.amount_rwf, 0);
  ownerDone.forEach((w) => entry('platform_withdrawal', 'debit', w.amount_rwf, w.created_at, { reference: w.reference, description: 'Owner withdrawal' }));
  const ownerProcessing = state.owner.withdrawals.filter((w) => w.status === 'processing').reduce((s, w) => s + w.amount_rwf, 0);

  const vendorPayable = opening.vendor + vendorEarned - vendorOut;
  const driverPayable = opening.driver + driverEarned - driverOut;
  const ownerBalance = opening.owner + commission - ownerOut;
  const cash = held + refundsOwed + vendorPayable + driverPayable + ownerBalance;
  ledger.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return {
    cash_balance_rwf: cash,
    held_balance_rwf: held,
    refunds_owed_rwf: refundsOwed,
    vendor_payable_rwf: vendorPayable,
    driver_payable_rwf: driverPayable,
    commission_balance_rwf: ownerBalance,
    owner_balance_rwf: ownerBalance,
    owner_processing_rwf: ownerProcessing,
    total_collected_rwf: collected,
    total_commission_rwf: commission,
    total_vendor_payouts_rwf: vendorOut,
    total_driver_payouts_rwf: driverOut,
    total_refunded_rwf: refundsPaid,
    balanced: true,
    unreconciled_rwf: 0,
    reconciliation: { balanced: true, unreconciled_rwf: 0 },
    computed_at: nowIso(),
    ledger,
  };
}

function ownerOverview() {
  const { ledger, ...books } = computeBooks();
  const reservePercent = 10;
  const reserve = Math.round((books.owner_balance_rwf * reservePercent) / 100);
  const available = Math.max(0, books.owner_balance_rwf - reserve - books.owner_processing_rwf);
  const weekAgo = Date.now() - 7 * 86400_000;
  const thisWeek = state.owner.withdrawals.filter((w) => w.status !== 'cancelled' && new Date(w.created_at) > weekAgo).reduce((s, w) => s + w.amount_rwf, 0);
  const maxWeekly = 2000000;
  const destination = (id) => state.owner.destinations.find((d) => d.id === id);
  return {
    security: { uses_default_password: false, two_factor_enabled: state.admin2fa, default_jwt_secret: false },
    books,
    withdrawable: {
      available_rwf: available,
      max_now_rwf: Math.max(0, Math.min(available, 1000000, maxWeekly - thisWeek)),
      max_per_withdrawal_rwf: 1000000,
      max_weekly_rwf: maxWeekly,
      processing_rwf: books.owner_processing_rwf,
      reserve_percent: reservePercent,
      reserve_rwf: reserve,
      withdrawn_this_week_rwf: thisWeek,
    },
    blockers: [],
    destinations: state.owner.destinations,
    withdrawals: state.owner.withdrawals.map((w) => ({ ...w, destination: destination(w.destination_id) || null })),
    payout_settings: state.owner.payout_settings,
    sweep: state.owner.sweep,
    reconciliations: state.owner.reconciliations,
  };
}

/* Analytics: the last weeks of sales, with a steady demo history behind them. */
function analyticsSeries(days) {
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.now() - (days - 1 - i) * 86400_000);
    const key = day.toISOString().slice(0, 10);
    const real = state.orders.filter((o) => o.created_at.slice(0, 10) === key && o.status !== 'cancelled');
    const base = 38000 + ((i * 7919) % 41) * 1900 + (day.getDay() === 5 || day.getDay() === 6 ? 30000 : 0);
    return {
      period: key,
      orders: real.length + 6 + (i % 5),
      gross_rwf: base + real.reduce((s, o) => s + o.subtotal_rwf, 0),
    };
  });
}

function complaintView(c) {
  return { ...c, messages: c.messages, notes: c.notes };
}

function adminChatRow(chat) {
  const customer = findCustomer(chat.customer_id);
  const vendor = findVendor(chat.vendor_id);
  const messages = visibleMessages(chat);
  const last = messages.at(-1);
  return {
    id: chat.id,
    customer: { name: customer?.name, phone: customer?.phone_number },
    vendor: { name: vendor?.name, phone: vendor?.phone, vendor_type: vendor?.vendor_type },
    last_message_at: last?.created_at || null,
    last_message_preview: last?.body || '',
    last_message_role: last?.from || null,
    messages_count: messages.length,
  };
}

function lateRow(record) {
  const order = findOrder(record.order_id);
  const driver = findDriver(record.driver_id);
  const readyAt = order.ready_at || order.created_at;
  return {
    id: record.id,
    key: record.id,
    order_id: order.id,
    order_number: order.order_number,
    vendor: { name: findVendor(order.vendor_id)?.name },
    driver: { name: driver?.name, phone: driver?.phone },
    ready_at: readyAt,
    pickup_due_at: new Date(new Date(readyAt).getTime() + state.settings.timing.charge_after_minutes * 60_000).toISOString(),
    picked_up_at: order.picked_up_at || order.created_at,
    minutes_late: record.minutes_late,
    charge_status: record.charge_status,
    charge_rwf: record.charge_rwf,
    penalty_percent: record.penalty_percent,
    note: record.note,
    still_waiting: false,
    can_reassign: false,
    reassigned_at: null,
  };
}

const activeDeliveryOrders = () =>
  state.orders.filter((o) => o.fulfillment === 'delivery' && ['ready', ...ACTIVE_DRIVER].includes(o.status));

function adminLiveDelivery(order) {
  const d = delivery(order);
  const driver = order.driver_id ? findDriver(order.driver_id) : null;
  const live = liveView(order);
  return {
    id: d.id,
    order_id: order.id,
    order_number: order.order_number,
    status: d.status,
    status_label: d.status_label,
    vendor: { name: d.vendor.name },
    kitchen: { name: d.vendor.name, latitude: d.vendor.latitude, longitude: d.vendor.longitude },
    destination: order.delivery_location,
    driver: driver ? { id: driver.id, name: driver.name, phone: driver.phone, location: live.driver?.location || null } : null,
    kitchen_ready: d.kitchen_ready,
    pickup_due_at: d.pickup_due_at,
    offered_to: driver ? 1 : state.drivers.filter((x) => x.is_online && x.verification_status === 'approved').length,
    late: false,
    late_pickup: null,
    updated_at: order.history.at(-1)?.at || order.created_at,
  };
}

function operationsRules() {
  const s = state.settings;
  return {
    dispatch: { ...s.dispatch, offered_when: 'when the kitchen marks the order ready', updated_at: s.updated_at },
    customer_pickup: { max_wrong_codes: s.max_wrong_codes, code_digits: 6 },
    pickup_clock: {
      grace_minutes: s.timing.charge_after_minutes,
      warning_after_minutes: s.timing.warning_minutes,
      reassign_after_minutes: s.timing.reassign_after_minutes,
    },
    fees: { base_rwf: 500, per_km_rwf: 200, minimum_rwf: 800, driver_share_percent: DRIVER_SHARE_PERCENT, ranges: s.delivery_fee_ranges },
    sms: { configured: false, note: 'Demo mode: no SMS is sent; codes are shown on screen.' },
    tracking: { google_key_configured: false, place_search_provider: 'Demo places', routes_provider: 'Demo routes' },
    limits: {
      radius_km: [1, 20, 1],
      max_offer_recipients: [1, 50],
      location_max_age_minutes: [1, 60],
      rebroadcast_every_seconds: [15, 600],
      max_active_deliveries: [1, 5],
      platform_delivery_max_km: [3, 50, 1],
      pickup_code_max_attempts: [3, 10],
    },
  };
}

const RULE_FIELDS = {
  radius_km: 'radius_km',
  max_offer_recipients: 'max_drivers_per_broadcast',
  location_max_age_minutes: 'driver_location_max_age_minutes',
  rebroadcast_every_seconds: 'rebroadcast_every_seconds',
  max_active_deliveries: 'max_active_deliveries_per_driver',
  platform_delivery_max_km: 'platform_delivery_max_km',
};

function nearbyDrivers(order, query) {
  const vendor = findVendor(order.vendor_id);
  const radius = Number(query.get('radius')) || state.settings.dispatch.radius_km;
  const current = order.driver_id ? findDriver(order.driver_id) : null;
  return {
    order_number: order.order_number,
    kitchen: { name: vendor.name },
    kitchen_ready: !['placed', 'confirmed', 'preparing'].includes(order.status),
    pickup_due_at: delivery(order).pickup_due_at,
    late: false,
    collected: ['picked_up', 'out_for_delivery', 'delivered'].includes(order.status),
    radius_km: radius,
    current_driver: current ? { name: current.name, phone: current.phone } : null,
    drivers: state.drivers
      .filter((d) => d.verification_status === 'approved' && d.id !== order.driver_id)
      .map((d) => {
        const km = driverPoint(d) ? distanceKm(driverPoint(d), vendorPoint(vendor)) : null;
        const active = driverAccount(d).active_deliveries_count;
        return {
          id: d.id,
          name: d.name,
          phone: d.phone,
          vehicle_type: d.vehicle_type,
          is_online: d.is_online,
          distance_km: km,
          within_radius: km != null && km <= radius,
          has_capacity: active < state.settings.dispatch.max_active_deliveries_per_driver,
          active_deliveries: active,
          location_known: km != null,
          location_fresh: d.is_online,
          location_updated_at: km != null ? nowIso() : null,
        };
      })
      .sort((a, b) => (a.distance_km ?? 99) - (b.distance_km ?? 99)),
  };
}

const extraAdminRoutes = [
  ['PUT', '/admin/orders/:id/commission', (r, p) => {
    admin(r);
    const order = findOrder(p.id);
    const b = r.body || {};
    const clearing = b.percent === null || b.percent === '';
    const percent = clearing ? null : Number(b.percent);
    if (!clearing && (typeof b.percent === 'boolean' || !Number.isFinite(percent) || percent < 0 || percent > 100)) {
      fail(400, 'percent must be a number from 0 to 100.', 'VALIDATION_ERROR', { percent: 'invalid' });
    }
    const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : '';
    if (!reason) fail(400, 'Say why this order gets a different commission.', 'VALIDATION_ERROR', { reason: 'required' });
    if (order.status === 'delivered') fail(409, 'The kitchen has already been paid for this order, so its commission can no longer change.', 'COMMISSION_LOCKED');
    if (order.status === 'cancelled') fail(409, 'This order was refunded, so it has no commission to change.', 'COMMISSION_LOCKED');
    order.commission_override = percent == null ? null : { percent, reason, set_at: nowIso() };
    const split = moneySplit(order);
    return { order: adminOrder(order), commission: { percent: split.percent, override: percent != null, commissionRwf: split.commission, vendorPayout: split.payout } };
  }],
  ['POST', '/admin/auth/verify-2fa', (r) => {
    checkOtp(r.body.code);
    return { token: TOKENS.admin, admin: adminProfile() };
  }],
  ['POST', '/admin/auth/change-password', (r) => {
    admin(r);
    if (String(r.body.new_password || r.body.password || 'x').length < 8) fail(400, 'Use at least 8 characters.');
    return { ok: true };
  }],
  ['POST', '/admin/auth/2fa/start', (r) => {
    admin(r);
    return codeSent();
  }],
  ['POST', '/admin/auth/2fa/enable', (r) => {
    admin(r);
    checkOtp(r.body.code);
    state.admin2fa = true;
    findMember(DEMO_IDS.admin).phone = r.body.phone || findMember(DEMO_IDS.admin).phone;
    return { admin: adminProfile() };
  }],
  ['POST', '/admin/auth/2fa/disable', (r) => {
    admin(r);
    checkOtp(r.body.code);
    state.admin2fa = false;
    return { admin: adminProfile() };
  }],
  ['POST', '/admin/auth/action-code', (r) => {
    admin(r);
    return codeSent();
  }],
  ['GET', '/admin/auth/invitations/:token', (r, p) => {
    const member = state.team.find((m) => `demo-invite-${m.id}` === p.token && m.status === 'invited');
    if (!member) fail(404, 'This invitation link is not valid any more. Ask the owner for a new one.');
    const role = roleOf(member.role);
    return {
      invitation: {
        email: member.email, role: role.id, role_label: role.label, role_description: role.description,
        phone_verified: Boolean(member.invitePhoneVerified), verified_phone: member.invitePhoneVerified ? '•••••••••' + member.invitePhoneVerified.slice(-3) : '',
      },
    };
  }],
  // Joining: phone + SMS code before the password (the demo code is DEMO_OTP).
  ['POST', '/admin/auth/invitations/:token/phone/send-code', (r, p) => {
    const member = state.team.find((m) => `demo-invite-${m.id}` === p.token && m.status === 'invited') || fail(404, 'This invitation link is not valid any more.');
    const phone = String(r.body.phone || '').replace(/\s/g, '');
    if (!/^(07[2389]\d{7}|\+?2507[2389]\d{7})$/.test(phone)) fail(400, 'phone_number is not a valid Rwandan phone number.');
    member.invitePhonePending = phone;
    member.invitePhoneVerified = '';
    return { sent_to: '•••••••••' + phone.slice(-3), expires_in_seconds: 300, resend_after_seconds: 30, dev_otp: DEMO_OTP };
  }],
  ['POST', '/admin/auth/invitations/:token/phone/verify', (r, p) => {
    const member = state.team.find((m) => `demo-invite-${m.id}` === p.token && m.status === 'invited') || fail(404, 'This invitation link is not valid any more.');
    if (!member.invitePhonePending) fail(400, 'Enter your phone number and request a code first.');
    checkOtp(r.body.code);
    member.invitePhoneVerified = member.invitePhonePending;
    return { phone_verified: true, verified_phone: '•••••••••' + member.invitePhoneVerified.slice(-3), valid_for_minutes: 30 };
  }],
  ['POST', '/admin/auth/invitations/:token/accept', (r, p) => {
    const member = state.team.find((m) => `demo-invite-${m.id}` === p.token && m.status === 'invited') || fail(404, 'This invitation link is not valid any more.');
    if (!member.invitePhoneVerified) fail(403, 'Verify your phone number before creating your password.', 'PHONE_VERIFICATION_REQUIRED');
    member.phone = member.invitePhoneVerified;
    member.two_factor_enabled = true;
    member.status = 'active';
    member.name = r.body.name || member.name || member.email.split('@')[0];
    member.invite_expires_at = null;
    return { ok: true };
  }],

  ['GET', '/admin/team', (r) => {
    admin(r);
    return { members: state.team.map(teamView), roles: ROLES, categories: PERMISSION_CATEGORIES, permissions: PERMISSIONS };
  }],
  ['POST', '/admin/team/invitations', (r) => {
    admin(r);
    const email = String(r.body.email || '').trim().toLowerCase() || fail(400, 'Enter their email address.');
    if (state.team.some((m) => m.email === email)) fail(409, 'This person is already on the team.');
    const member = {
      id: nextId('adm'), name: r.body.name || '', email, phone: r.body.phone || '', role: r.body.role || 'support',
      status: 'invited', is_owner: false, two_factor_enabled: false, last_login_at: null,
      invite_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
    state.team.push(member);
    return { member: teamView(member), invite_url: inviteUrl(member) };
  }],
  ['POST', '/admin/team/:id/resend-invitation', (r, p) => {
    admin(r);
    const member = findMember(p.id);
    member.invite_expires_at = new Date(Date.now() + 7 * 86400_000).toISOString();
    return { member: teamView(member), invite_url: inviteUrl(member) };
  }],
  ['PATCH', '/admin/team/:id/role', (r, p) => {
    admin(r);
    const member = findMember(p.id);
    if (member.is_owner) fail(400, 'The owner’s role cannot change.');
    member.role = r.body.role;
    return { member: teamView(member) };
  }],
  ['POST', '/admin/team/:id/deactivate', (r, p) => {
    admin(r);
    const member = findMember(p.id);
    if (member.is_owner) fail(400, 'The owner cannot be deactivated.');
    member.status = 'disabled';
    return { member: teamView(member) };
  }],
  ['POST', '/admin/team/:id/reactivate', (r, p) => {
    admin(r);
    const member = findMember(p.id);
    member.status = 'active';
    if (r.body?.role) member.role = r.body.role;
    return { member: teamView(member) };
  }],
  ['DELETE', '/admin/team/:id', (r, p) => {
    admin(r);
    if (findMember(p.id).is_owner) fail(400, 'The owner cannot be removed.');
    state.team = state.team.filter((m) => m.id !== p.id);
    return { ok: true };
  }],

  ['GET', '/admin/actions', (r) => {
    admin(r);
    const q = String(r.query.get('search') || '').toLowerCase();
    const action = r.query.get('action');
    const list = state.audit.filter((log) => (!action || log.action.startsWith(action)) && (!q || matches(log.action, q) || matches(log.target_label, q) || matches(log.admin_name, q)));
    return adminList(list, r.query);
  }],

  ['GET', '/admin/analytics/overview', (r) => {
    admin(r);
    const series = analyticsSeries(30);
    const gross = series.reduce((s, p) => s + p.gross_rwf, 0);
    const delivered = state.orders.filter((o) => o.status !== 'cancelled');
    const topVendors = visibleVendors()
      .map((v) => ({ vendor_id: v.id, name: v.name, orders: delivered.filter((o) => o.vendor_id === v.id).length + Math.round(v.reviews_count / 10), gross_rwf: vendorTotals(v).sales }))
      .sort((a, b) => b.gross_rwf - a.gross_rwf)
      .slice(0, 5);
    const deliveryStatuses = {};
    state.orders.filter((o) => o.fulfillment === 'delivery').forEach((o) => {
      const s = deliveryStatusOf(o);
      deliveryStatuses[s] = (deliveryStatuses[s] || 0) + 1;
    });
    return {
      sales: {
        gross_rwf: gross,
        orders: series.reduce((s, p) => s + p.orders, 0),
        commission_percent: COMMISSION_PERCENT,
        commission_rwf: Math.round((gross * COMMISSION_PERCENT) / 100),
        delivery_fees_rwf: Math.round(gross * 0.08),
      },
      orders_created: series.reduce((s, p) => s + p.orders, 0),
      signups: { customers: state.customers.length + 41, vendors: state.vendors.length, drivers: state.drivers.length },
      top_vendors: topVendors,
      deliveries_by_status: deliveryStatuses,
      complaints_by_status: counts(state.complaints, 'status'),
    };
  }],
  ['GET', '/admin/analytics/sales', (r) => {
    admin(r);
    const granularity = r.query.get('granularity') || 'day';
    const days = analyticsSeries(granularity === 'month' ? 180 : granularity === 'week' ? 84 : 30);
    if (granularity === 'day') return { granularity, series: days };
    const size = granularity === 'week' ? 7 : 30;
    const series = [];
    for (let i = 0; i < days.length; i += size) {
      const chunk = days.slice(i, i + size);
      series.push({ period: chunk[0].period, orders: chunk.reduce((s, p) => s + p.orders, 0), gross_rwf: chunk.reduce((s, p) => s + p.gross_rwf, 0) });
    }
    return { granularity, series };
  }],
  ['GET', '/admin/analytics/payouts', (r) => {
    admin(r);
    return {
      withdrawals_by_status: byStatus(payoutRows(), (w) => w.amount_rwf),
      top_vendor_balances: visibleVendors().map(vendorBalanceRow).sort((a, b) => b.available_balance_rwf - a.available_balance_rwf).slice(0, 5)
        .map((row) => ({ vendor_id: row.id, name: row.name, available_balance_rwf: row.available_balance_rwf })),
    };
  }],

  ['GET', '/admin/chats', (r) => {
    admin(r);
    const q = String(r.query.get('search') || '').toLowerCase();
    const rows = state.chats.map(adminChatRow).filter((c) => !q || matches(c.customer.name, q) || matches(c.vendor.name, q));
    return adminList(rows, r.query);
  }],
  ['GET', '/admin/chats/:id', (r, p) => {
    admin(r);
    const chat = state.chats.find((c) => c.id === p.id) || fail(404, 'Chat not found.');
    return {
      conversation: adminChatRow(chat),
      messages: visibleMessages(chat).map((m) => ({ id: m.id, author_role: m.from, body: m.body, created_at: m.created_at })),
      has_more: false,
    };
  }],

  ['POST', '/admin/commissions', (r) => {
    admin(r);
    const rule = { id: nextId('com'), ...r.body };
    (state.commissions = state.commissions || []).push(rule);
    return { commission: rule };
  }],
  ['PUT', '/admin/commissions/:id', (r, p) => {
    admin(r);
    const rule = (state.commissions || []).find((c) => c.id === p.id);
    if (rule) Object.assign(rule, r.body);
    return { commission: rule || { id: p.id, ...r.body } };
  }],
  ['DELETE', '/admin/commissions/:id', (r, p) => {
    admin(r);
    state.commissions = (state.commissions || []).filter((c) => c.id !== p.id);
    return { ok: true };
  }],

  ['GET', '/admin/complaints', (r) => {
    admin(r);
    const q = String(r.query.get('search') || '').toLowerCase();
    const list = state.complaints.filter((c) =>
      ['status', 'priority', 'category'].every((key) => !r.query.get(key) || c[key] === r.query.get(key)) &&
      (!q || matches(c.subject, q) || matches(c.reference, q) || matches(c.raised_by.name, q)));
    const c = counts(state.complaints, 'status');
    return { ...adminList(list.map(complaintView), r.query), counts: { ...c, unread: state.complaints.filter((x) => x.unread).length } };
  }],
  ['GET', '/admin/complaints/:id', (r, p) => {
    admin(r);
    const complaint = state.complaints.find((c) => c.id === p.id) || fail(404, 'Complaint not found.');
    complaint.unread = false;
    return { complaint: complaintView(complaint) };
  }],
  ['POST', '/admin/complaints', (r) => {
    admin(r);
    const b = r.body;
    const customer = state.customers.find((c) => c.phone_number === b.phone);
    const complaint = {
      id: nextId('cmp'),
      reference: `CMP-${state.nextId}`,
      subject: b.subject,
      description: b.description,
      category: b.category || 'other',
      priority: b.priority || 'medium',
      status: 'open',
      unread: false,
      raised_by: customer
        ? { role: 'customer', user_id: customer.id, name: customer.name, phone: customer.phone_number }
        : { role: 'guest', user_id: null, name: b.name || 'Caller', phone: b.phone || '' },
      messages: [],
      notes: [],
      created_at: nowIso(),
      last_message_at: nowIso(),
    };
    state.complaints.unshift(complaint);
    return { complaint: complaintView(complaint) };
  }],
  ['PATCH', '/admin/complaints/:id', (r, p) => {
    const me_ = admin(r);
    const complaint = state.complaints.find((c) => c.id === p.id) || fail(404, 'Complaint not found.');
    const b = r.body;
    if (b.status) complaint.status = b.status;
    if (b.priority) complaint.priority = b.priority;
    if (b.note) complaint.notes.push({ id: nextId('cn'), author_name: me_.name, body: b.note, at: nowIso() });
    if (b.reply) {
      complaint.messages.push({ id: nextId('cm'), author_role: 'admin', author_name: me_.name, body: b.reply, at: nowIso() });
      complaint.last_message_at = nowIso();
    }
    return { complaint: complaintView(complaint) };
  }],

  ['GET', '/admin/deliveries/live', (r) => {
    admin(r);
    return adminList(activeDeliveryOrders().map(adminLiveDelivery), r.query);
  }],
  ['GET', '/admin/deliveries/:id/live', (r, p) => {
    admin(r);
    return liveView(findOrder(String(p.id).replace(/^del-/, '')));
  }],
  ['GET', '/admin/operations/live-map', (r) => {
    admin(r);
    return {
      generated_at: nowIso(),
      kitchens: visibleVendors().filter((v) => v.is_open).map((v) => ({ id: v.id, name: v.name, neighborhood: v.neighborhood, latitude: v.latitude, longitude: v.longitude })),
      drivers: state.drivers.filter((d) => d.verification_status === 'approved' && d.latitude != null).map((d) => ({
        id: d.id, name: d.name, phone: d.phone, plate_number: d.plate_number, vehicle_type: d.vehicle_type,
        counts_for_dispatch: d.is_online,
        location: { latitude: d.latitude, longitude: d.longitude, updated_at: nowIso() },
      })),
      deliveries: activeDeliveryOrders().map(adminLiveDelivery),
    };
  }],
  ['GET', '/admin/operations/late-pickups', (r) => {
    admin(r);
    const status = r.query.get('charge_status');
    const rows = state.late.map(lateRow).filter((row) => !status || row.charge_status === status);
    return { ...adminList(rows, r.query), pending_charges: state.late.filter((l) => l.charge_status === 'pending').length, still_waiting: 0 };
  }],
  ['GET', '/admin/operations/rules', (r) => {
    admin(r);
    return operationsRules();
  }],
  ['PUT', '/admin/operations/rules', (r) => {
    admin(r);
    Object.entries(RULE_FIELDS).forEach(([field, key]) => {
      if (r.body[field] != null) state.settings.dispatch[key] = Number(r.body[field]);
    });
    if (r.body.pickup_code_max_attempts != null) state.settings.max_wrong_codes = Number(r.body.pickup_code_max_attempts);
    state.settings.updated_at = nowIso();
    return operationsRules();
  }],
  ['GET', '/admin/operations/delivery-timing', (r) => {
    admin(r);
    return { timing: { ...state.settings.timing, updated_at: state.settings.updated_at } };
  }],
  ['PUT', '/admin/operations/delivery-timing', (r) => {
    admin(r);
    const b = r.body;
    if (!(b.warning_minutes < b.charge_after_minutes)) fail(400, 'The warning must come before the late charge.');
    state.settings.timing = { warning_minutes: b.warning_minutes, charge_after_minutes: b.charge_after_minutes, reassign_after_minutes: b.reassign_after_minutes };
    state.settings.updated_at = nowIso();
    return { timing: { ...state.settings.timing, updated_at: state.settings.updated_at } };
  }],
  ['GET', '/admin/settings/delivery-fees', (r) => {
    admin(r);
    return deliveryFeeSettings();
  }],
  ['GET', '/admin/settings/delivery-fees/records', (r) => {
    admin(r);
    // The demo keeps no per-order price records.
    return { items: [], total: 0, page: 1, limit: 20, summary: { orders: 0, fees_rwf: 0, avg_distance_m: null, avg_fee_rwf: null } };
  }],
  ['PUT', '/admin/settings/delivery-fees', (r) => {
    admin(r);
    if (r.body.ranges !== undefined) state.settings.delivery_fee_ranges = r.body.ranges || [];
    if (r.body.per_meter !== undefined) state.settings.per_meter = { ...DEMO_PER_METER, ...r.body.per_meter };
    state.settings.updated_at = nowIso();
    return deliveryFeeSettings();
  }],
  ['GET', '/admin/settings/approvals', (r) => {
    admin(r);
    return { required: state.approvals_required ?? false, updated_at: state.approvals_updated_at || null };
  }],
  ['PUT', '/admin/settings/approvals', (r) => {
    admin(r);
    if (typeof r.body.required !== 'boolean') fail(400, 'Choose on or off.');
    state.approvals_required = r.body.required;
    state.approvals_updated_at = nowIso();
    const released = { businesses: 0, hosts: 0, taxi_drivers: 0, type_changes: 0, host_events: 0 };
    return { required: state.approvals_required, updated_at: state.approvals_updated_at, released };
  }],
  ['GET', '/admin/settings/banks', (r) => {
    admin(r);
    return { banks: state.banks, updated_at: state.settings.updated_at };
  }],
  ['PUT', '/admin/settings/banks', (r) => {
    admin(r);
    state.banks = r.body.banks || [];
    return { banks: state.banks, updated_at: nowIso() };
  }],

  ['GET', '/admin/orders/:id/nearby-drivers', (r, p) => {
    admin(r);
    return nearbyDrivers(findOrder(p.id), r.query);
  }],
  ['POST', '/admin/orders/:id/reassign-driver', (r, p) => {
    admin(r);
    const order = findOrder(p.id);
    const driver = findDriver(r.body.driver_id) || fail(404, 'Delivery worker not found.');
    if (['picked_up', 'out_for_delivery', 'delivered', 'cancelled'].includes(order.status)) fail(400, 'This order was already collected.');
    order.auto = false;
    order.driver_id = driver.id;
    if (order.status === 'ready') setStatus(order, 'assigned', `Assigned to ${driver.name} by support`);
    else order.history.push({ status: order.status, at: nowIso(), note: `Assigned to ${driver.name} by support` });
    notify(`driver:${driver.id}`, 'delivery_assigned', 'Delivery assigned to you', `Support gave you order ${order.order_number}.`);
    return { order: adminOrder(order) };
  }],

  ['GET', '/admin/payouts', (r) => {
    admin(r);
    const status = r.query.get('status');
    const type = r.query.get('payee_type');
    return adminList(payoutRows().filter((w) => (!status || w.status === status) && (!type || w.payee_type === type)), r.query);
  }],
  ['GET', '/admin/payouts/summary', (r) => {
    admin(r);
    const type = r.query.get('payee_type');
    return { by_status: byStatus(payoutRows().filter((w) => !type || w.payee_type === type), (w) => w.amount_rwf) };
  }],
  ['GET', '/admin/payouts/balances', (r) => {
    admin(r);
    if (r.query.get('payee_type') === 'driver') {
      const rows = state.drivers.map((d) => {
        const account = driverAccount(d);
        return { id: d.id, name: d.name, phone: d.phone, vehicle_type: d.vehicle_type, available_balance_rwf: account.available_balance_rwf, total_earnings_rwf: d.total_earnings_rwf, completed_deliveries: d.completed_deliveries };
      });
      return adminList(rows.sort((a, b) => b.available_balance_rwf - a.available_balance_rwf), r.query);
    }
    return adminList(state.vendors.map(vendorBalanceRow).sort((a, b) => b.available_balance_rwf - a.available_balance_rwf), r.query);
  }],
  ['PATCH', '/admin/payouts/:id', (r, p) => {
    admin(r);
    checkCode(r.body.action_code);
    const w = state.withdrawals.find((x) => x.id === p.id) || fail(404, 'Withdrawal not found.');
    if (r.body.status === 'completed' && !String(r.body.reference || '').trim()) fail(400, 'Enter the transfer reference.');
    w.status = r.body.status;
    w.reference = r.body.reference || w.reference;
    w.failure_reason = r.body.status === 'failed' ? r.body.reason || 'Payment failed' : '';
    w.processed_at = nowIso();
    const [type, id] = w.owner.split(':');
    notify(`${type}:${id}`, 'payout', w.status === 'completed' ? 'Withdrawal sent' : 'Withdrawal failed',
      `${w.amount_rwf.toLocaleString()} RWF ${w.status === 'completed' ? 'was sent' : 'could not be sent'}.`);
    return { withdrawal: payoutRow(w) };
  }],

  ['GET', '/admin/refunds', (r) => {
    admin(r);
    const status = r.query.get('status');
    const q = String(r.query.get('search') || '').toLowerCase();
    const rows = state.refunds.map((rf) => {
      const order = state.orders.find((o) => o.id === rf.order_id);
      const customer = order && findCustomer(order.customer_id);
      return { ...rf, amount_rwf: refundAmount(rf), order_number: order?.order_number, customer: { name: customer?.name, phone: customer?.phone_number } };
    }).filter((rf) => (!status || rf.status === status) && (!q || matches(rf.order_number, q) || matches(rf.customer.name, q)));
    const sum = (s) => {
      const list = state.refunds.filter((rf) => rf.status === s);
      return { count: list.length, amount_rwf: list.reduce((t, rf) => t + refundAmount(rf), 0) };
    };
    return {
      ...adminList(rows, r.query),
      summary: { pending: sum('pending'), completed: sum('completed'), failed: sum('failed') },
      payout_service: { automatic: false, label: 'Manual (demo)' },
    };
  }],
  ['PATCH', '/admin/refunds/:id', (r, p) => {
    admin(r);
    const refund = state.refunds.find((rf) => rf.id === p.id) || fail(404, 'Refund not found.');
    refund.status = r.body.status;
    refund.reference = r.body.reference || refund.reference;
    refund.failure_reason = r.body.status === 'failed' ? r.body.reason || '' : '';
    refund.completed_at = r.body.status === 'completed' ? nowIso() : null;
    return { refund };
  }],

  ['GET', '/admin/platform/wallet', (r) => {
    admin(r);
    const { ledger, ...account } = computeBooks();
    const type = r.query.get('type');
    const { page, limit, total, slice } = paginate(ledger.filter((t) => !type || t.type === type), r.query, 20);
    return { account, transactions: slice, page, limit, total };
  }],
  ['GET', '/admin/platform/transactions', (r) => {
    admin(r);
    const { ledger } = computeBooks();
    const { page, limit, total, slice } = paginate(ledger, r.query, 20);
    return { transactions: slice, page, limit, total };
  }],
  ['GET', '/admin/platform/owner', (r) => {
    admin(r);
    return ownerOverview();
  }],
  ['POST', '/admin/platform/owner/withdrawals', (r) => {
    admin(r);
    checkCode(r.body.otp_code);
    const overview = ownerOverview();
    const amount = Number(r.body.amount_rwf);
    if (!amount || amount < 1000) fail(400, 'The smallest withdrawal is 1,000 RWF.');
    if (amount > overview.withdrawable.max_now_rwf) fail(400, `You can withdraw up to ${overview.withdrawable.max_now_rwf.toLocaleString()} RWF now.`);
    const destination = state.owner.destinations.find((d) => d.id === r.body.destination_id && d.ready) || fail(400, 'Choose where to send the money.');
    const withdrawal = { id: nextId('ow'), amount_rwf: amount, status: 'processing', destination_id: destination.id, reference: '', failure_reason: '', source: r.body.source || 'manual', created_at: nowIso() };
    state.owner.withdrawals.unshift(withdrawal);
    if (withdrawal.source === 'weekly_sweep') state.owner.sweep = { last_at: nowIso(), last_amount_rwf: amount };
    return { withdrawal };
  }],
  ['POST', '/admin/platform/owner/withdrawals/:id/complete', (r, p) => {
    admin(r);
    const w = state.owner.withdrawals.find((x) => x.id === p.id) || fail(404, 'Withdrawal not found.');
    w.status = 'completed';
    w.reference = r.body.reference || w.reference;
    return { withdrawal: w };
  }],
  ['POST', '/admin/platform/owner/withdrawals/:id/cancel', (r, p) => {
    admin(r);
    const w = state.owner.withdrawals.find((x) => x.id === p.id) || fail(404, 'Withdrawal not found.');
    w.status = 'cancelled';
    w.failure_reason = r.body.reason || 'Cancelled';
    return { withdrawal: w };
  }],
  ['POST', '/admin/platform/owner/destinations', (r) => {
    admin(r);
    checkCode(r.body.otp_code);
    const { otp_code: _code, ...form } = r.body;
    const destination = { id: nextId('dst'), ...form, ready: true, activates_at: null };
    state.owner.destinations.push(destination);
    return { destination };
  }],
  ['POST', '/admin/platform/owner/destinations/:id/remove', (r, p) => {
    admin(r);
    checkCode(r.body.otp_code);
    state.owner.destinations = state.owner.destinations.filter((d) => d.id !== p.id);
    return { ok: true };
  }],
  ['POST', '/admin/platform/owner/adjustments', (r) => {
    admin(r);
    checkCode(r.body.otp_code);
    return { ok: true };
  }],
  ['POST', '/admin/platform/owner/reconciliations', (r) => {
    admin(r);
    const cash = computeBooks().cash_balance_rwf;
    const statement = Number(r.body.statement_balance_rwf) || 0;
    const check = {
      id: nextId('rec'),
      account_label: r.body.account_label,
      statement_date: r.body.statement_date,
      statement_balance_rwf: statement,
      system_cash_rwf: cash,
      difference_rwf: statement - cash,
      matches: statement === cash,
      note: r.body.note || '',
    };
    state.owner.reconciliations.unshift(check);
    return { reconciliation: check };
  }],
  ['PUT', '/admin/platform/owner/payout-settings', (r) => {
    admin(r);
    checkCode(r.body.otp_code);
    const b = r.body;
    const phone = b.method === 'mobile_money';
    state.owner.payout_settings = {
      method: b.method,
      account: { provider: phone ? b.network : b.bank_name, account_name: b.account_name, account_number: phone ? b.phone : b.account_number },
      schedule: b.schedule,
    };
    return { payout_settings: state.owner.payout_settings };
  }],

  ['GET', '/admin/users/:id', (r, p) => {
    admin(r);
    const user = adminUsers().find((u) => u.id === p.id) || fail(404, 'User not found.');
    const orders = state.orders.filter((o) => o.customer_id === p.id || o.vendor_id === p.id || o.driver_id === p.id).slice(0, 20).map(adminOrder);
    return { user, orders };
  }],
  ['POST', '/admin/users/:id/erase', (r, p) => {
    admin(r);
    const customer = findCustomer(p.id) || fail(404, 'Only customers can be erased.');
    Object.assign(customer, { name: 'Erased customer', phone_number: '', email: '', status: 'erased', profile_image_url: '' });
    return { ok: true };
  }],
  ['PATCH', '/admin/vendors/:id/nationwide', (r, p) => {
    admin(r);
    findVendor(p.id) || fail(404, 'Vendor not found.');
    fail(403, 'Taking part in nationwide events is up to the kitchen. Send it an invitation instead.', 'CONSENT_REQUIRED');
  }],
  ['GET', '/admin/consent-requests', (r) => {
    admin(r);
    return adminConsentList(r.query);
  }],
  ['POST', '/admin/consent-requests/:id/withdraw', (r, p) => {
    const who = admin(r);
    expireConsentRequests();
    const req = consentRequests().find((x) => x.id === p.id) || fail(404, 'This request was not found.', 'CONSENT_REQUEST_NOT_FOUND');
    if (req.status !== 'pending') fail(409, 'This request has already been answered or closed.', 'CONSENT_REQUEST_CLOSED');
    const by = { type: 'admin', id: who.id || '', name: who.name || 'KitchenLink' };
    Object.assign(req, { status: 'withdrawn', closed_reason: 'cancelled', result: { from: null, to: null } });
    req.events.push(consentEvent('withdrawn', by, String(r.body.note || '').trim().slice(0, 300)));
    notify(`vendor:${req.vendor_id}`, 'account_update', 'A request was withdrawn', 'KitchenLink withdrew its request. Nothing changed.');
    return { request: consentView(req, { forAdmin: true }) };
  }],
  ['GET', '/admin/vendors/:id/consent-requests', (r, p) => {
    admin(r);
    findVendor(p.id) || fail(404, 'Vendor not found.');
    const query = new URLSearchParams(r.query);
    query.set('vendor_id', p.id);
    return adminConsentList(query);
  }],
  ['POST', '/admin/vendors/:id/consent-requests', (r, p) => {
    const vendor = findVendor(p.id) || fail(404, 'Vendor not found.');
    return proposeConsent(r, vendor);
  }],
];

/* -------------------------------- routing -------------------------------- */


/* ------------------------------ My Neighbour ------------------------------ */
// People-to-people messages (demo): a few neighbours to find, one chat to start with.
const nb = () => {
  if (!state.neighbour) {
    const t = Date.now();
    state.neighbour = {
      profiles: {},
      people: [
        { key: 'p:aline', handle: 'naline01', display_name: 'Aline Uwase', username: 'aline_u', discoverable: true, online: true },
        { key: 'p:bosco', handle: 'nbosco02', display_name: 'Jean Bosco Habimana', username: null, discoverable: true, online: false, services: ['Plumbing', 'Water tanks'] },
        { key: 'p:claudine', handle: 'nclaud03', display_name: 'Claudine Mukamana', username: 'claudine', discoverable: true, online: true, services: ['Tailoring'] },
      ],
      groups: [{ id: 'nbg-1', name: 'Kiyovu neighbours', admins: ['me'], members: ['me', 'p:aline', 'p:claudine'], unread: 0, archived: false, messages: [
        { id: 'nbm-g1', from: 'system', body: 'You created the group "Kiyovu neighbours".', created_at: new Date(t - 7200000).toISOString() },
        { id: 'nbm-g2', from: 'p:claudine', body: 'Water is back on our street 💧', created_at: new Date(t - 1800000).toISOString() },
      ] }],
      posts: [{ id: 'nbp-1', author: 'p:aline', body: 'I need an electrician in Kiyovu this afternoon. My lights keep going off.', service: 'Electrician', created_at: new Date(t - 5400000).toISOString() }],
      comments: [{ id: 'nbcm-1', post: 'nbp-1', author: 'p:claudine', parent: null, body: 'My cousin is an electrician. I can send you his number.', created_at: new Date(t - 4800000).toISOString() }],
      chats: [{ id: 'nbc-1', a: 'me', b: 'p:aline', unread: 1, archived: false, messages: [
        { id: 'nbm-1', from: 'p:aline', body: 'Hi neighbour! Do you know a good bakery near Kiyovu?', created_at: new Date(t - 3600000).toISOString() },
      ] }],
      blocks: [],
      reports: [],
    };
  }
  // Demo data saved before groups and posts existed.
  state.neighbour.groups = state.neighbour.groups || [];
  state.neighbour.posts = state.neighbour.posts || [];
  state.neighbour.comments = state.neighbour.comments || [];
  return state.neighbour;
};
const nbMe = (r) => {
  const token = bearer(r);
  const role = ['customer', 'vendor', 'driver'].find((key) => TOKENS[key] === token) || fail(401, 'Please sign in again.');
  const account = me[role](r);
  const key = `${role}:${account.id}`;
  const store = nb();
  if (!store.profiles[key]) {
    store.profiles[key] = { key, handle: `nme${String(account.id).slice(-6)}`, display_name: account.owner_name || account.name || 'KitchenLink member', username: null, discoverable: true, show_online: true };
  }
  return store.profiles[key];
};
const nbPerson = (key) => nb().people.find((p) => p.key === key) || Object.values(nb().profiles).find((p) => p.key === key);
const nbPublic = (p) => (p ? { handle: p.handle, display_name: p.display_name, username: p.username || null, online: Boolean(p.online), available: true, services: p.services || [] } : { handle: null, display_name: 'You', username: null, online: false, available: true, services: [] });
const nbBlocked = (key) => nb().blocks.some((b) => b.by === 'me' && b.who === key);
const nbItem = (chat) => {
  const other = nbPerson(chat.b);
  const last = chat.messages[chat.messages.length - 1];
  return {
    id: chat.id, category: 'direct', title: other.display_name, with: nbPublic(other),
    last_message_at: last?.created_at || null, last_message_preview: last ? (last.body || 'Photo') : '',
    last_message_mine: last?.from === 'me', unread_count: chat.unread, archived: chat.archived,
    open_url: `/neighbour?c=${chat.id}`, workspace: null, read_only: false,
  };
};
const nbChat = (id) => nb().chats.find((c) => c.id === id) || nb().groups.find((g) => g.id === id) || fail(404, 'Conversation not found.', 'CONVERSATION_NOT_FOUND');
const nbGroupItem = (g) => {
  const last = g.messages[g.messages.length - 1];
  const author = last && last.from !== 'system' && last.from !== 'me' ? `${nbPerson(last.from)?.display_name || 'Someone'}: ` : '';
  return {
    id: g.id, category: 'group', title: g.name, with: null,
    group: { name: g.name, description: '', member_count: g.members.length, i_am_admin: g.admins.includes('me') },
    last_message_at: last?.created_at || null, last_message_preview: last ? `${author}${last.body || (last.kind === 'video' ? 'Video' : 'Photo')}` : '',
    last_message_mine: last?.from === 'me', unread_count: g.unread, archived: g.archived,
    open_url: `/neighbour?c=${g.id}`, workspace: null, read_only: false,
  };
};
const nbFileKind = (file) => (String(file.type).startsWith('image/') ? 'image' : String(file.type).startsWith('video/') ? 'video' : 'file');
const nbMessage = (chat, m) => ({
  id: m.id, kind: m.from === 'system' ? 'system' : m.kind || 'text', mine: m.from === 'me', system: m.from === 'system', body: m.body || '',
  ...(chat.group || chat.members ? { author: m.from === 'me' || m.from === 'system' ? null : { handle: nbPerson(m.from)?.handle || null, display_name: nbPerson(m.from)?.display_name || 'Former member' } } : {}),
  attachment: m.attachment ? { ...m.attachment, url: `/neighbour/conversations/${chat.id}/messages/${m.id}/attachment` } : null,
  created_at: m.created_at, status: m.from === 'me' ? 'read' : null,
});
/* ------------------- My Neighbour: nearby services (demo) ------------------- */
// Providers list services; customers book a free time and pay (simulated here).
const SVC_POLICY = { platform_fee_percent: 10, free_cancel_minutes: 60, late_cancel_fee_percent: 50, pay_within_minutes: 15, booking_days_ahead: 14, min_payout_rwf: 1000, payment_methods: ['mobile_money'] };
const svcWeek = (open = '08:00', close = '18:00', days = [1, 2, 3, 4, 5, 6]) => days.map((day) => ({ day, open, close }));
// Service menus (backend NEARBY_SERVICES_MENU.md): categories, default services and switches.
const svcCatalog = () => {
  const store = nb();
  if (!store.serviceCatalog) {
    store.serviceCatalog = {
      categories: SVC_DEFAULT_CATEGORIES.map((c) => ({ ...c, description: '', active: true, allow_custom: true, pricing_models: [] })),
      templates: SVC_DEFAULT_TEMPLATES.map((t, i) => ({
        option_groups: [], add_ons: [], quantities: [], requirements: [],
        ...parseServiceConfig({ ...t }),
        id: `svt-${i + 1}`, key: t.key, category_key: t.category_key, name: t.name, description: t.description || '',
        duration_minutes: t.duration_minutes, sort: t.sort || 100, active: true, version: 1,
      })).map((t) => (t.pricing?.model === 'DURATION' ? { ...t, duration_minutes: Math.min(...t.pricing.durations.map((d) => d.minutes)) } : t)),
      settings: { custom_services: true, quotations: true, multi_service: true, teams: true, discounts: true, car_rental: true, car_rental_review: false, currencies: [] },
    };
  }
  return store.serviceCatalog;
};
const svcCategoryView = (c, count) => ({
  key: c.key, name: c.name, icon: c.icon || '', description: c.description || '', sort: c.sort, active: c.active !== false,
  pricing_models: c.pricing_models?.length ? c.pricing_models : SVC_MODELS, allow_custom: c.allow_custom !== false, form_words: svcFormWordsFor(c.key), ...(count !== undefined ? { count } : {}),
});
const svcTemplateView = (t) => ({
  id: t.id, key: t.key, category: t.category_key, name: t.name, description: t.description || '', duration_minutes: t.duration_minutes,
  pricing: t.pricing, option_groups: t.option_groups || [], add_ons: t.add_ons || [], quantities: t.quantities || [], requirements: t.requirements || [],
  price_label: priceLabel(t), from_price_rwf: fromPrice(t), version: t.version || 1, sort: t.sort, active: t.active !== false,
});
const svcActiveCategories = () => svcCatalog().categories.filter((c) => c.active !== false).sort((a, b) => (a.sort || 0) - (b.sort || 0));
const svcMenu = (owner) => {
  const store = svc();
  store.menus = store.menus || {};
  store.menus[owner] = store.menus[owner] || { published: true, title: '', about: '', buffer_minutes: 0, team: [] };
  return store.menus[owner];
};
// The currencies prices are also shown in (display only), like the server.
const svcCurrencies = () => (svcCatalog().settings.currencies || []).filter((c) => c.active !== false);
const svcSwitches = () => { const s = svcCatalog().settings; return { multi_service: s.multi_service !== false, teams: s.teams !== false, quotations: s.quotations !== false, discounts: s.discounts !== false, currencies: publicCurrencies(svcCurrencies()) }; };
const svcTeamFor = (s) => {
  if (svcCatalog().settings.teams === false) return [];
  const allowed = s.team_member_ids || [];
  return svcMenu(s.owner).team.filter((t) => t.active && (!allowed.length || allowed.includes(t.id)));
};
const svcHidden = (s) => !svcMenu(s.owner).published || (s.category !== 'other' && !svcActiveCategories().some((c) => c.key === s.category));
const svc = () => {
  const store = nb();
  if (!store.services) {
    store.services = [
      { id: 'nbs-1', owner: 'p:aline', category: 'barbershop', category_name: '', name: 'Haircut', description: 'Clean cuts for men and boys.', price_rwf: 3000, duration_minutes: 30, location: { label: 'Kiyovu, KN 3 Rd', lat: -1.9506, lng: 30.0588 }, hours: svcWeek('08:00', '19:00'), status: 'active', created_at: nowIso() },
      { id: 'nbs-2', owner: 'p:bosco', category: 'car_wash', category_name: '', name: 'Basic wash', description: '', price_rwf: 5000, duration_minutes: 45, location: { label: 'Kimironko, near the market', lat: -1.9495, lng: 30.1262 }, hours: svcWeek('07:00', '18:00', [0, 1, 2, 3, 4, 5, 6]), status: 'active', created_at: nowIso() },
      { id: 'nbs-3', owner: 'p:claudine', category: 'other', category_name: 'Tailoring', name: 'Dress fitting', description: 'Bring your fabric.', price_rwf: 8000, duration_minutes: 60, location: { label: 'Nyamirambo', lat: -1.9784, lng: 30.0443 }, hours: svcWeek(), status: 'active', created_at: nowIso() },
    ];
    store.serviceBookings = [];
    store.serviceWallets = {};
  }
  return store;
};
// Today's discounts, like the server: Rwanda's date and the platform switch.
const svcPricingOpts = () => ({ today: rwandaToday(), discounts: svcCatalog().settings.discounts !== false });
const svcPriceView = (s, mine) => {
  const opts = svcPricingOpts();
  const running = activeDiscount(s, opts);
  const regular = priceLabel(s);
  const shown = priceLabel(s, opts);
  return {
    price_label: shown, from_price_rwf: discountedFromPrice(s, opts), regular_price_label: running && shown !== regular ? regular : null,
    discount_active: Boolean(running),
    discount_label: running ? (running.label || (running.kind === 'percent' ? `${running.value}% off` : `RWF ${running.value.toLocaleString('en-US')} off`)) : null,
    price_equivalents: equivalents(shown, svcCurrencies()),
    ...(mine ? { discount: s.discount || null } : {}),
  };
};
const svcLabel = (s) => (s.category === 'other' ? s.category_name || 'Other' : svcCatalog().categories.find((c) => c.key === s.category)?.name || 'Other');
const svcView = (s, mine) => ({
  id: s.id, category: s.category, category_name: s.category === 'other' ? s.category_name : '', category_label: svcLabel(s), name: s.name,
  description: s.description || '', price_rwf: s.price_rwf, ...svcPriceView(s, Boolean(mine) && s.owner === mine.key), duration_minutes: s.duration_minutes,
  pricing: s.pricing || { model: 'FIXED', price_rwf: s.price_rwf }, option_groups: s.option_groups || [], add_ons: s.add_ons || [], quantities: s.quantities || [], requirements: s.requirements || [],
  image_url: s.image_url || '', template_key: s.template_key || '', template_version: s.template_version ?? null, team_member_ids: s.team_member_ids || [],
  location: s.location, hours: s.hours, status: s.status,
  provider: { handle: (nbPerson(s.owner) || mine)?.handle || null, display_name: (nbPerson(s.owner) || mine)?.display_name || 'Someone' },
  is_mine: Boolean(mine) && s.owner === mine.key,
  ...(Boolean(mine) && s.owner === mine.key ? { review: s.review?.status ? { status: s.review.status, note: s.review.note || '' } : null } : {}),
  distance_km: null, created_at: s.created_at,
});
const svcFind = (id) => svc().services.find((s) => s.id === id && s.status !== 'removed') || fail(404, 'This service is not available.');
const svcActive = (id) => {
  const s = svcFind(id);
  if (s.status !== 'active' || svcHidden(s)) fail(404, 'This service is not available.');
  return s;
};
const svcRwanda = (date) => { const d = new Date(new Date(date).getTime() + 7200000); return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
// Two different team members never block each other; no member (a solo provider) blocks everyone.
const svcBlocks = (b, member) => !b.slot_member || !member || b.slot_member === member;
const svcSlots = (s, date, { minutes = s.duration_minutes, member = null } = {}) => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const out = [];
  const team = svcTeamFor(s);
  const people = (member ? team.filter((t) => t.id === member) : team).filter((t) => !t.days?.length || t.days.includes(day));
  if (team.length && !people.length) return out;
  const resources = team.length ? people.map((t) => t.id) : [''];
  const buffer = svcMenu(s.owner).buffer_minutes || 0;
  const holds = svc().serviceBookings.filter((b) => b.owner === s.owner && ['pending_payment', 'confirmed', 'completed'].includes(b.status));
  for (const w of s.hours.filter((h) => h.day === day)) {
    const [oh, om] = w.open.split(':').map(Number);
    const [ch, cm] = w.close.split(':').map(Number);
    for (let t = oh * 60 + om; t + minutes <= ch * 60 + cm; t += 30) {
      const start = new Date(Date.parse(`${date}T00:00:00Z`) + t * 60000 - 7200000);
      const blockEnd = new Date(start.getTime() + (minutes + buffer) * 60000);
      if (start.getTime() < Date.now() + 30 * 60000) continue;
      const free = resources.filter((r) => !holds.some((b) => svcBlocks(b, r) && new Date(b.starts_at) < blockEnd && new Date(b.block_end || b.ends_at) > start));
      if (!free.length) continue;
      out.push({ starts_at: start.toISOString(), time: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, team_member_ids: free.filter(Boolean) });
    }
  }
  return out;
};
// The services of one booking: the one booked plus up to four more of the same provider's.
const svcBookingServices = (s, body, { mineOk = false } = {}) => {
  const more = Array.isArray(body.more_services) ? body.more_services : [];
  if (more.length && svcCatalog().settings.multi_service === false) fail(403, 'Book one service at a time for now.', 'MULTI_SERVICE_CLOSED');
  if (more.length > 4) fail(400, 'Up to 5 services in one booking.');
  const services = [s];
  const selections = [body.selection || {}];
  for (const m of more) {
    const other = svc().services.find((x) => x.id === String(m?.service_id) && x.status !== 'removed' && (mineOk || x.status === 'active'));
    if (!other || other.owner !== s.owner) fail(400, 'Add services from the same provider.');
    if (services.includes(other)) fail(400, 'Each service once per booking: choose the quantity instead.');
    services.push(other);
    selections.push(m?.selection || {});
  }
  return { services, selections };
};
const svcFee = (b) => (b.status === 'confirmed' && (new Date(b.starts_at).getTime() - Date.now()) / 60000 < 60 ? Math.round((b.kind === 'rental' ? b.rental.charges_rwf : b.price_rwf) * 0.5) : 0);
const svcBookingView = (b, me) => {
  if (b.kind === 'rental') return rentalBookingView(b, me);
  const isCustomer = b.customer === me.key;
  const provider = nbPerson(b.owner) || (b.owner === me.key ? me : null);
  const customer = nbPerson(b.customer) || (b.customer === me.key ? me : null);
  return {
    id: b.id, reference: b.reference, listing_id: b.listing_id, role: isCustomer ? 'customer' : 'provider', status: b.status, payment_status: b.payment_status,
    service: { name: b.name, category_label: b.category_label, location_label: b.location_label, lat: null, lng: null },
    price_rwf: b.price_rwf, items: b.items || [], subtotal_rwf: b.subtotal_rwf ?? b.price_rwf, discount_rwf: b.discount_rwf || 0, currency: 'RWF', price_equivalents: amountEquivalents(b.price_rwf, svcCurrencies()), price_status: b.price_status || 'confirmed',
    team_member: b.team_member?.id ? b.team_member : null,
    duration_minutes: b.duration_minutes, starts_at: b.starts_at, ends_at: b.ends_at, note: b.note || '',
    provider: { handle: provider?.handle || null, display_name: provider?.display_name || 'Someone' },
    customer: { handle: customer?.handle || null, display_name: customer?.display_name || 'Someone' },
    paid_rwf: b.paid_rwf, refunded_rwf: b.refunded_rwf || 0, fee_rwf: b.fee_rwf || 0, expires_at: null, cancelled_by: b.cancelled_by || null, cancel_reason: b.cancel_reason || '', created_at: b.created_at,
    quote: b.quote ? { requested_at: null, price_rwf: 0, duration_minutes: null, message: '', valid_until: null, sent_at: null, accepted_at: null, ...b.quote } : null,
    adjustments: b.adjustments || [],
    pending_adjustment: svcPendingAdj(b),
    ...(isCustomer
      ? {
        confirmation_code: b.status === 'confirmed' ? b.code : null, can_pay: false, can_cancel: SVC_OPEN.includes(b.status), cancellation_fee_rwf: svcFee(b), can_complete: b.status === 'confirmed' && !svcPendingAdj(b),
        can_accept_quote: b.status === 'quoted' && Date.parse(b.quote?.valid_until || 0) > Date.now(), can_answer_adjustment: b.status === 'confirmed' && svcPendingAdj(b)?.status === 'pending',
      }
      : {
        provider_earning_rwf: b.provider_earning_rwf || 0, platform_fee_rwf: b.platform_fee_rwf || 0, can_cancel: SVC_OPEN.includes(b.status), can_complete: b.status === 'confirmed' && !svcPendingAdj(b), complete_blocked: b.status === 'confirmed' && svcPendingAdj(b) ? 'A change of price is waiting for the customer. You can finish it once they answer.' : null, needs_code: true,
        can_quote: ['quote_requested', 'quoted'].includes(b.status), can_adjust: b.status === 'confirmed' && !b.settled_at && !svcPendingAdj(b),
      }),
  };
};
// Quotations and price changes (backend NEARBY_SERVICES_MENU.md, "Quotations and price changes").
const SVC_OPEN = ['quote_requested', 'quoted', 'requested', 'pending_payment', 'confirmed'];
const svcPendingAdj = (b) => (b.adjustments || []).find((a) => a.status === 'pending') || null;
const svcHeld = (b) => Math.max(0, (b.paid_rwf || 0) - (b.refunded_rwf || 0));
const svcBooking = (r, id) => {
  const me = nbMe(r);
  const b = svc().serviceBookings.find((x) => x.id === id && (x.customer === me.key || x.owner === me.key)) || fail(404, 'Booking not found.');
  return { me, b };
};
const svcWallet = (key) => { const w = svc().serviceWallets; w[key] = w[key] || { balance_rwf: 0, total_earned_rwf: 0, payouts: [] }; return w[key]; };
const svcCredit = (b, amount) => {
  const fee = Math.round(amount * 0.1);
  b.provider_earning_rwf = amount - fee;
  b.platform_fee_rwf = fee;
  b.settled_at = nowIso();
  const w = svcWallet(b.owner);
  w.balance_rwf += amount - fee;
  w.total_earned_rwf += amount - fee;
};
// CAR RENTAL (backend CAR_RENTAL.md), like the server: vehicles, the cheapest
// mix of the owner's periods, the deposit apart, and rentals as bookings.
const RENTAL_LABELS = { sedan: 'Sedan', suv: 'SUV', hatchback: 'Hatchback', pickup: 'Pickup', van: 'Van', minibus: 'Minibus', luxury: 'Luxury', coupe: 'Coupe', convertible: 'Convertible', other: 'Other' };
const RENTAL_HOLDING = ['requested', 'pending_payment', 'confirmed', 'active', 'returned'];
const rentalFmt = (n) => `RWF ${Math.round(n).toLocaleString('en-US')}`;
const rentalStore = () => {
  const store = svc();
  if (!store.rentalVehicles) {
    store.rentalVehicles = [{
      id: 'rv-1', owner: 'p:bosco', brand: 'Toyota', model: 'RAV4', year: 2020, category: 'suv', transmission: 'automatic', fuel: 'petrol', seats: 5, registration: 'RAD 123 A',
      description: 'Clean, with air conditioning.', images: [], location: { label: 'Kimironko', lat: -1.9495, lng: 30.1262 },
      tariff: { hourly_rwf: 6000, daily_rwf: 40000, weekly_rwf: 220000, monthly_rwf: null, custom: [], min_hours: 4, discounts: [{ min_days: 3, percent: 10 }] },
      options: { self_drive: true, chauffeur: true, chauffeur_rwf_per_day: 15000, pickup: true, delivery: true, delivery_rwf: 5000, airport: false, airport_rwf: null, mileage_km_per_day: 200, extra_km_rwf: 200, insurance: [{ id: 'cdw', name: 'Collision cover', description: '', rwf_per_day: 5000, required: false }], extras: [{ id: 'seat', name: 'Child seat', price_rwf: 2000, per: 'day' }] },
      deposit_rwf: 100000, buffer_minutes: 120, instant_booking: true, status: 'available', published: true, blocked: [], review: { status: 'active', note: '', at: null }, created_at: nowIso(),
    }];
    store.rentalAgreements = { 'p:bosco': { terms: 'Return the car clean and with the same fuel. No smoking.', fuel_policy: 'Same level as at pickup', late_return: 'Each hour late is charged per hour', requirements: { min_age: 23, licence_years_min: 2, licence_required: true, id_required: false, other: '' }, updated_at: nowIso() } };
  }
  return store;
};
const rentalCharge = (t, hours) => {
  const periods = [[t.hourly_rwf, 1, 'hour', 'hours'], [t.daily_rwf, 24, 'day', 'days'], [t.weekly_rwf, 168, 'week', 'weeks'], [t.monthly_rwf, 720, 'month (30 days)', 'months (30 days)'], ...(t.custom || []).map((c) => [c.price_rwf, c.hours, c.label, c.label])]
    .filter(([price, h]) => price > 0 && h > 0).map(([price, h, one, many]) => ({ price, hours: h, one, many }));
  if (!periods.length || hours < 1) return null;
  const best = new Array(hours + 1).fill(Infinity);
  const pick = new Array(hours + 1).fill(-1);
  best[0] = 0;
  for (let h = 1; h <= hours; h += 1) periods.forEach((p, i) => { const c = best[Math.max(0, h - p.hours)] + p.price; if (c < best[h]) { best[h] = c; pick[h] = i; } });
  const counts = new Map();
  for (let h = hours; h > 0; h = Math.max(0, h - periods[pick[h]].hours)) counts.set(periods[pick[h]], (counts.get(periods[pick[h]]) || 0) + 1);
  return { amount_rwf: best[hours], label: [...counts.entries()].sort((a, b) => b[0].hours - a[0].hours).map(([p, n]) => `${n} ${n === 1 ? p.one : p.many} × ${rentalFmt(p.price)}`).join(' + ') };
};
const rentalPrice = (v, body = {}) => {
  const o = v.options; const t = v.tariff;
  const hours = Math.ceil((Date.parse(body.return_at) - Date.parse(body.pickup_at)) / 3600000);
  const days = Math.max(1, Math.ceil(hours / 24));
  const lines = []; const errors = {};
  const charge = rentalCharge(t, hours);
  if (!charge) errors.tariff = 'This vehicle has no price for that period.';
  if (hours < (t.min_hours || 1)) errors.return_at = `The shortest rental is ${t.min_hours} hours.`;
  if (charge) lines.push({ kind: 'rental', label: `Rental: ${charge.label}`, amount_rwf: charge.amount_rwf });
  const pct = charge ? (t.discounts || []).filter((d) => days >= d.min_days).reduce((m, d) => Math.max(m, d.percent), 0) : 0;
  const discount = charge && pct ? Math.round((charge.amount_rwf * pct) / 100) : 0;
  if (discount) lines.push({ kind: 'discount', label: `${pct}% off (${days} days or more)`, amount_rwf: -discount });
  if (body.driver === 'chauffeur') { if (!o.chauffeur) errors.driver = 'This vehicle is not offered with a driver.'; else lines.push({ kind: 'extra', label: `Driver: ${days} ${days === 1 ? 'day' : 'days'} × ${rentalFmt(o.chauffeur_rwf_per_day)}`, amount_rwf: o.chauffeur_rwf_per_day * days }); }
  if (body.handover === 'delivery') { if (!o.delivery) errors.handover = 'This vehicle is not delivered.'; else if (o.delivery_rwf) lines.push({ kind: 'extra', label: 'Delivery to you', amount_rwf: o.delivery_rwf }); }
  if (body.handover === 'airport') { if (!o.airport) errors.handover = 'Airport pickup is not offered for this vehicle.'; else if (o.airport_rwf) lines.push({ kind: 'extra', label: 'Airport pickup', amount_rwf: o.airport_rwf }); }
  const ins = body.insurance_id ? o.insurance.find((i) => i.id === body.insurance_id) : o.insurance.find((i) => i.required);
  if (ins?.rwf_per_day) lines.push({ kind: 'extra', label: `${ins.name}: ${days} ${days === 1 ? 'day' : 'days'} × ${rentalFmt(ins.rwf_per_day)}`, amount_rwf: ins.rwf_per_day * days });
  for (const id of body.extras || []) { const x = o.extras.find((e) => e.id === id); if (x) lines.push({ kind: 'extra', label: x.per === 'day' ? `${x.name}: ${days} ${days === 1 ? 'day' : 'days'} × ${rentalFmt(x.price_rwf)}` : x.name, amount_rwf: x.per === 'day' ? x.price_rwf * days : x.price_rwf }); }
  const charges = lines.reduce((s, l) => s + l.amount_rwf, 0);
  return { hours, days, lines, rental_rwf: lines.filter((l) => l.kind !== 'extra').reduce((s, l) => s + l.amount_rwf, 0), extras_rwf: lines.filter((l) => l.kind === 'extra').reduce((s, l) => s + l.amount_rwf, 0), discount_rwf: discount, charges_rwf: charges, deposit_rwf: v.deposit_rwf || 0, total_rwf: charges + (v.deposit_rwf || 0), insurance: ins ? { id: ins.id, name: ins.name } : null, included_km: o.mileage_km_per_day ? o.mileage_km_per_day * days : null, extra_km_rwf: o.extra_km_rwf || null, errors };
};
const rentalFromLabel = (t) => (t.daily_rwf ? `${rentalFmt(t.daily_rwf)} / day` : t.hourly_rwf ? `${rentalFmt(t.hourly_rwf)} / hour` : t.weekly_rwf ? `${rentalFmt(t.weekly_rwf)} / week` : t.monthly_rwf ? `${rentalFmt(t.monthly_rwf)} / month` : '');
const rentalHolds = (v) => svc().serviceBookings.filter((b) => b.kind === 'rental' && b.vehicle_id === v.id && RENTAL_HOLDING.includes(b.status) && Date.parse(b.block_end) > Date.now());
const rentalShown = (v) => {
  if (v.status !== 'available') return v.status;
  const holds = rentalHolds(v);
  if (holds.some((b) => ['active', 'returned'].includes(b.status))) return 'rented';
  return holds.length ? 'reserved' : 'available';
};
const rentalTitle = (v) => `${v.brand} ${v.model} ${v.year}`;
const rentalVehicleView = (v, me) => {
  const mine = me && v.owner === me.key;
  const owner = nbPerson(v.owner) || (mine ? me : null);
  const holds = rentalHolds(v);
  return {
    id: v.id, title: rentalTitle(v), brand: v.brand, model: v.model, year: v.year, category: v.category, category_label: RENTAL_LABELS[v.category] || 'Other', transmission: v.transmission, fuel: v.fuel, seats: v.seats,
    description: v.description || '', images: v.images, image_url: v.images[0]?.url || '', location: v.location, tariff: v.tariff, from_label: rentalFromLabel(v.tariff), daily_price_rwf: rentalCharge(v.tariff, 24)?.amount_rwf ?? null,
    options: v.options, deposit_rwf: v.deposit_rwf, deposit_label: v.deposit_rwf ? `${rentalFmt(v.deposit_rwf)} refundable deposit` : '', buffer_minutes: v.buffer_minutes, instant_booking: v.instant_booking, status: rentalShown(v),
    provider: owner ? { handle: owner.handle, display_name: owner.display_name } : null, distance_km: null,
    ...(mine || me === null ? { registration: v.registration, own_status: v.status, published: v.published, review: v.review, blocked: v.blocked.filter((b) => Date.parse(b.to) > Date.now()), upcoming_rentals: holds.filter((b) => ['confirmed', 'active', 'returned'].includes(b.status)).length, requests: holds.filter((b) => b.status === 'requested').length } : {}),
  };
};
const rentalAgreementView = (a = {}) => ({ terms: a.terms || '', fuel_policy: a.fuel_policy || '', late_return: a.late_return || '', requirements: { min_age: a.requirements?.min_age ?? null, licence_years_min: a.requirements?.licence_years_min ?? null, licence_required: a.requirements?.licence_required !== false, id_required: a.requirements?.id_required === true, other: a.requirements?.other || '' }, updated_at: a.updated_at || null });
const rentalOn = () => { if (svcCatalog().settings.car_rental === false) fail(403, 'Car rental is not available right now.', 'CAR_RENTAL_OFF'); };
const rentalVehicle = (id) => rentalStore().rentalVehicles.find((v) => v.id === id && !v.deleted) || fail(404, 'Vehicle not found.');
const rentalOwn = (r, id) => { const me = nbMe(r); const v = rentalVehicle(id); if (v.owner !== me.key) fail(404, 'Vehicle not found.'); return { me, v }; };
const rentalConflict = (v, from, to, except) => {
  const end = to + (v.buffer_minutes || 0) * 60000;
  const block = v.blocked.find((b) => Date.parse(b.from) < end && Date.parse(b.to) > from);
  if (block) return block.reason === 'maintenance' ? 'The car is in maintenance then.' : 'The car is not available then.';
  return rentalHolds(v).some((b) => b.id !== except && Date.parse(b.starts_at) < end && Date.parse(b.block_end) > from) ? 'The car is already booked then. Choose other times.' : null;
};
const rentalVehicleBody = (body, existing = {}) => {
  const pick = (k) => (body[k] !== undefined ? body[k] : existing[k]);
  const out = {
    brand: String(pick('brand') || '').trim(), model: String(pick('model') || '').trim(), year: Number(pick('year')), category: pick('category') || 'sedan', transmission: pick('transmission') || 'automatic', fuel: pick('fuel') || 'petrol', seats: Number(pick('seats') ?? 5),
    registration: String(pick('registration') || '').trim().toUpperCase(), description: String(pick('description') || ''), location: pick('location') || existing.location || { label: '', lat: null, lng: null },
    tariff: { hourly_rwf: null, daily_rwf: null, weekly_rwf: null, monthly_rwf: null, custom: [], min_hours: 1, discounts: [], ...(pick('tariff') || {}) },
    options: { self_drive: true, chauffeur: false, pickup: true, delivery: false, airport: false, insurance: [], extras: [], ...(pick('options') || {}) },
    deposit_rwf: Number(pick('deposit_rwf') || 0), buffer_minutes: Number(pick('buffer_minutes') ?? 120), instant_booking: pick('instant_booking') === true, status: pick('status') || 'available', published: pick('published') !== false,
  };
  if (!out.brand) fail(400, 'Enter the make of the car (for example Toyota).');
  if (!out.model) fail(400, 'Enter the model (for example RAV4).');
  if (!(out.year >= 1980)) fail(400, 'Enter the year the car was made.');
  if (out.registration.length < 3) fail(400, 'Enter the plate number.');
  const t = out.tariff;
  if (![t.hourly_rwf, t.daily_rwf, t.weekly_rwf, t.monthly_rwf].some((x) => x > 0) && !t.custom.length) fail(400, 'Enter at least one price (per hour, day, week or month).');
  out.options.insurance = out.options.insurance.map((i) => ({ ...i, id: i.id || nextId('ins') }));
  out.options.extras = out.options.extras.map((x) => ({ ...x, id: x.id || nextId('ext') }));
  t.custom = t.custom.map((c) => ({ ...c, id: c.id || nextId('per') }));
  return out;
};
const rentalBookingView = (b, me) => {
  const isCustomer = b.customer === me.key;
  const isProvider = b.owner === me.key;
  const provider = nbPerson(b.owner) || (isProvider ? me : null);
  const customer = nbPerson(b.customer) || (isCustomer ? me : null);
  const r = b.rental;
  const vehicle = isCustomer && ['requested', 'pending_payment'].includes(b.status) ? (({ registration, ...rest }) => rest)(r.vehicle) : r.vehicle;
  const open = ['requested', 'pending_payment', 'confirmed'].includes(b.status);
  return {
    id: b.id, kind: 'rental', vehicle_id: b.vehicle_id, reference: b.reference, listing_id: b.vehicle_id, role: isProvider && !isCustomer ? 'provider' : isCustomer ? 'customer' : 'admin', status: b.status, payment_status: b.payment_status,
    service: { name: b.name, category_label: 'Car rental', location_label: b.location_label, lat: null, lng: null },
    price_rwf: b.price_rwf, items: [], subtotal_rwf: b.price_rwf, discount_rwf: 0, currency: 'RWF', price_equivalents: amountEquivalents(b.price_rwf, svcCurrencies()), price_status: 'confirmed', team_member: null,
    duration_minutes: b.duration_minutes, starts_at: b.starts_at, ends_at: b.ends_at, note: b.note || '',
    provider: { handle: provider?.handle || null, display_name: provider?.display_name || 'Someone' }, customer: { handle: customer?.handle || null, display_name: customer?.display_name || 'Someone' },
    paid_rwf: b.paid_rwf || 0, refunded_rwf: b.refunded_rwf || 0, fee_rwf: b.fee_rwf || 0, expires_at: ['requested', 'pending_payment'].includes(b.status) ? b.expires_at : null, cancelled_by: b.cancelled_by || null, cancel_reason: b.cancel_reason || '', created_at: b.created_at,
    quote: null, adjustments: [], pending_adjustment: null,
    rental: { ...r, vehicle, pickup_at: b.starts_at, return_at: b.ends_at },
    can_complete: false,
    ...(isCustomer ? { confirmation_code: b.status === 'confirmed' ? b.code : null, can_pay: b.status === 'pending_payment', can_cancel: open, cancellation_fee_rwf: svcFee(b), can_answer_charges: b.status === 'returned' && r.charges_status === 'pending' } : {}),
    ...(isProvider ? { provider_earning_rwf: b.provider_earning_rwf || 0, platform_fee_rwf: b.platform_fee_rwf || 0, can_cancel: open, can_accept: b.status === 'requested', can_handover: b.status === 'confirmed', can_return: b.status === 'active', needs_code: true, handover_blocked: null } : {}),
  };
};
const rentalSettle = (b, extra, status, note = '') => {
  const held = svcHeld(b);
  const toOwner = Math.min(held, b.rental.charges_rwf + extra);
  svcCredit(b, toOwner);
  b.fee_rwf = extra;
  b.refunded_rwf = (b.refunded_rwf || 0) + (held - toOwner);
  Object.assign(b.rental, { charges_status: status, charges_taken_rwf: extra, deposit_refund_rwf: held - toOwner, ...(note ? { resolution: { note, at: nowIso(), charges_rwf: extra } } : {}) });
  b.status = 'completed';
};
const svcCheck = (body, existing) => {
  const cat = svcCatalog();
  const saved = existing?.id ? existing : null;
  const out = { ...(existing || {}) };
  for (const key of ['category', 'category_name', 'name', 'description', 'location', 'hours', 'status', 'team_member_ids']) if (body[key] !== undefined) out[key] = body[key];
  const categories = svcActiveCategories();
  if (!['other', ...categories.map((c) => c.key)].includes(out.category)) fail(400, 'Choose a category.');
  if (out.category === 'other' && cat.settings.custom_services === false && out.category !== saved?.category) fail(403, 'New categories are not open right now. Choose one of the categories.', 'CUSTOM_SERVICES_CLOSED');
  if (out.category === 'other' && String(out.category_name || '').trim().length < 2) fail(400, 'Name your category (for example Tailoring).');
  if (out.category !== 'other') out.category_name = '';
  if (String(out.name || '').trim().length < 2) fail(400, 'Give the service a name.');
  Object.assign(out, parseServiceConfig(body, saved));
  const model = out.pricing?.model || 'FIXED';
  if (!out.pricing) {
    if (!saved || body.price_rwf !== undefined) {
      if (!Number.isInteger(Number(body.price_rwf)) || Number(body.price_rwf) < 100) fail(400, 'Set a fixed price from 100 to 5000000 RWF.');
      out.price_rwf = Number(body.price_rwf);
    }
  } else if (body.price_rwf !== undefined && !body.pricing) {
    if (model !== 'FIXED') fail(400, 'This service is priced by its choices: change the prices there.');
    out.pricing = { ...out.pricing, price_rwf: Number(body.price_rwf) };
  }
  if (out.pricing && body.pricing) {
    const category = categories.find((c) => c.key === out.category);
    if (category?.pricing_models?.length && !category.pricing_models.includes(model)) fail(400, 'This category does not allow that way of pricing.');
    if (model === 'QUOTATION' && cat.settings.quotations === false) fail(403, 'Quotations are not open right now. Choose another way of pricing.', 'QUOTATIONS_CLOSED');
  }
  if (body.discount !== undefined) {
    const discount = parseDiscount(body.discount, { model });
    if (discount && cat.settings.discounts === false) fail(403, 'Discounts are not open right now.', 'DISCOUNTS_CLOSED');
    out.discount = discount;
  } else if (model === 'QUOTATION' && out.discount) out.discount = null;
  if (model === 'DURATION') out.duration_minutes = Math.min(...out.pricing.durations.map((d) => d.minutes));
  else if (!saved || body.duration_minutes !== undefined) out.duration_minutes = Number(body.duration_minutes) || 30;
  if (String(out.location?.label || '').trim().length < 2) fail(400, 'Say where you offer the service.');
  if (!['draft', 'active', 'paused'].includes(out.status || 'active')) fail(400, 'Choose draft, active or paused.');
  if ((out.team_member_ids || []).some((id) => !svcMenu(out.owner || '').team.some((t) => t.id === id))) fail(400, 'Choose people from your team.');
  if (out.pricing) out.price_rwf = fromPrice(out);
  out.hours = out.hours?.length ? out.hours : svcWeek();
  // Demo: a chosen photo is kept as it is (the server stores a file).
  if (body.image_base64) out.image_url = String(body.image_base64).startsWith('data:') ? body.image_base64 : `data:image/jpeg;base64,${body.image_base64}`;
  else if (body.image_url !== undefined) out.image_url = body.image_url || '';
  delete out.image_base64;
  return out;
};
const svcMenuView = (me) => ({
  menu: { ...svcMenu(me.key), handle: me.handle },
  services: svc().services.filter((s) => s.owner === me.key && s.status !== 'removed').slice().reverse().map((s) => svcView(s, me)),
  settings: svcCatalog().settings,
});
const svcPrice = (s, body, opts) => {
  const { services, selections } = svcBookingServices(s, body, opts);
  return priceBooking(services, selections, { strict: Boolean(opts?.strict), ...svcPricingOpts() });
};
const nearbyRoutes = [
  ['GET', '/neighbour/services/templates', (r) => {
    nbMe(r);
    const active = new Set(svcActiveCategories().map((c) => c.key));
    const list = svcCatalog().templates.filter((t) => t.active !== false && active.has(t.category_key) && (!r.query.category || t.category_key === r.query.category));
    return { templates: list.sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(svcTemplateView) };
  }],
  ['POST', '/neighbour/services/from-template', (r) => {
    const me = nbMe(r);
    const find = (id) => svcCatalog().templates.find((x) => x.id === String(id) && x.active !== false) || fail(404, 'This template is not available.');
    const latest = svc().services.find((s) => s.owner === me.key && s.status !== 'removed');
    let t;
    let copy;
    if (Array.isArray(r.body?.template_ids)) {
      // Several from the list as one service whose types they are (the backend's #combinedTemplates).
      const ids = [...new Set(r.body.template_ids.map(String))];
      if (ids.length < 2 || ids.length > 20) fail(400, 'Choose 2 to 20 services from the list.');
      const list = ids.map(find);
      if (list.some((x) => x.category_key !== list[0].category_key)) fail(400, 'Choose services from one category.');
      t = list[0];
      const types = list.map((x) => ({ name: x.name, minutes: Math.min(480, Math.max(10, x.duration_minutes || 30)), price_rwf: fromPrice(x) }));
      const base = Math.min(...types.map((x) => x.minutes));
      const extras = new Map();
      for (const x of list) for (const a of x.add_ons || []) { const k = String(a.name || '').trim().toLowerCase(); if (k && !extras.has(k)) extras.set(k, { name: a.name, price_rwf: a.price_rwf, duration_minutes: a.duration_minutes || 0, max_quantity: a.max_quantity || 1 }); }
      copy = {
        category: t.category_key, name: svcCatalog().categories.find((c) => c.key === t.category_key)?.name || t.name, description: '', duration_minutes: base, pricing: { model: 'VARIANT', price_rwf: 0 },
        option_groups: [{ name: 'Service', kind: 'single', required: true, options: types.map((x) => ({ name: x.name, price_rwf: x.price_rwf, duration_minutes: x.minutes - base })) }],
        add_ons: [...extras.values()].slice(0, 20), quantities: [], requirements: [],
        location: latest?.location, hours: latest?.hours, status: 'draft',
      };
    } else {
      t = find(r.body?.template_id);
      copy = {
        category: t.category_key, name: t.name, description: t.description, duration_minutes: t.duration_minutes, pricing: t.pricing,
        option_groups: t.option_groups, add_ons: t.add_ons, quantities: t.quantities, requirements: t.requirements,
        location: latest?.location, hours: latest?.hours, status: 'draft',
      };
    }
    const overrides = Object.fromEntries(Object.entries(r.body || {}).filter(([k]) => !['template_id', 'template_ids', 'category'].includes(k)));
    const s = { ...svcCheck({ ...copy, ...overrides }, { owner: me.key }), id: nextId('nbs'), owner: me.key, template_key: t.key, template_version: t.version || 1, created_at: nowIso() };
    svc().services.unshift(s);
    return { service: svcView(s, me) };
  }],
  ['GET', '/neighbour/services/menu', (r) => svcMenuView(nbMe(r))],
  ['PUT', '/neighbour/services/menu', (r) => {
    const me = nbMe(r);
    const menu = svcMenu(me.key);
    const body = r.body || {};
    if (body.published !== undefined) menu.published = Boolean(body.published);
    if (body.title !== undefined) menu.title = String(body.title || '').slice(0, 60);
    if (body.about !== undefined) menu.about = String(body.about || '').slice(0, 300);
    if (body.buffer_minutes !== undefined) {
      const n = Number(body.buffer_minutes);
      if (!Number.isInteger(n) || n < 0 || n > 120 || n % 5) fail(400, 'The break between bookings is 0 to 120 minutes, in steps of 5.');
      menu.buffer_minutes = n;
    }
    if (body.team !== undefined) {
      if (svcCatalog().settings.teams === false) fail(403, 'Teams are not open right now.', 'TEAMS_CLOSED');
      menu.team = (body.team || []).slice(0, 20).map((t) => {
        if (String(t?.name || '').trim().length < 2) fail(400, 'Each team member needs a name.');
        const known = menu.team.find((x) => x.id === t.id);
        return { id: known?.id || nextId('tm'), name: String(t.name).trim().slice(0, 40), active: t.active !== false, days: Array.isArray(t.days) ? t.days.map(Number) : [] };
      });
    }
    return svcMenuView(me);
  }],
  ['GET', '/neighbour/services/providers/:handle', (r, p) => {
    const me = nbMe(r);
    const person = [...nb().people, ...Object.values(nb().profiles)].find((x) => x.handle === String(p.handle).toLowerCase()) || fail(404, 'This provider is not available.');
    const menu = svcMenu(person.key);
    if (!menu.published && person.key !== me.key) fail(404, 'This provider is not available.');
    const sections = [];
    for (const s of svc().services.filter((x) => x.owner === person.key && x.status === 'active' && (x.category === 'other' || svcActiveCategories().some((c) => c.key === x.category))).slice().reverse()) {
      const view = svcView(s, me);
      let section = sections.find((x) => x.label === view.category_label);
      if (!section) sections.push((section = { key: view.category, label: view.category_label, services: [] }));
      section.services.push(view);
    }
    return {
      provider: { handle: person.handle, display_name: person.display_name },
      menu: { title: menu.title, about: menu.about, buffer_minutes: menu.buffer_minutes },
      team: svcCatalog().settings.teams === false ? [] : menu.team.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name })),
      sections, settings: svcSwitches(), policy: SVC_POLICY,
    };
  }],
  ['PUT', '/neighbour/services/:id/image', (r, p) => {
    const me = nbMe(r);
    const s = svcFind(p.id);
    if (s.owner !== me.key) fail(404, 'Service not found.');
    if (r.body?.image_base64) s.image_url = String(r.body.image_base64).startsWith('data:') ? r.body.image_base64 : `data:image/jpeg;base64,${r.body.image_base64}`;
    else if (r.body?.image_url !== undefined) s.image_url = r.body.image_url || '';
    else fail(400, 'Choose a photo.');
    return { service: svcView(s, me) };
  }],
  ['POST', '/neighbour/services/:id/price', (r, p) => {
    const me = nbMe(r);
    const s = svcFind(p.id);
    const mine = s.owner === me.key;
    if (!mine && (s.status !== 'active' || svcHidden(s))) fail(404, 'This service is not available.');
    const priced = svcPrice(s, r.body || {}, { mineOk: mine });
    return {
      items: priced.items.map(({ missing, ...item }) => item), subtotal_rwf: priced.subtotal_rwf, discount_rwf: priced.discount_rwf, total_rwf: priced.total_rwf, currency: 'RWF', total_equivalents: amountEquivalents(priced.total_rwf, svcCurrencies()),
      duration_minutes: priced.duration_minutes, buffer_minutes: svcMenu(s.owner).buffer_minutes, price_status: priced.price_status, missing: priced.missing,
      ready: priced.missing.length === 0 && priced.price_status !== 'quote' && priced.total_rwf >= 100,
    };
  }],
  ['GET', '/neighbour/services/categories', (r) => {
    nbMe(r);
    const active = svc().services.filter((s) => s.status === 'active' && !svcHidden(s));
    const custom = [...new Set(active.filter((s) => s.category === 'other').map((s) => s.category_name))];
    return {
      categories: svcActiveCategories().map((c) => {
        const templates = svcCatalog().templates.filter((t) => t.active !== false && t.category_key === c.key);
        return { ...svcCategoryView(c, active.filter((s) => s.category === c.key).length), suggestions: templates.map((t) => t.name), templates_count: templates.length };
      }),
      other_categories: custom.map((name) => ({ key: 'other', name, count: active.filter((s) => s.category_name === name).length })),
      other_form_words: { ...SVC_FORM_WORDS_DEFAULT },
      settings: { ...svcCatalog().settings, currencies: publicCurrencies(svcCurrencies()) },
      car_rental: { enabled: svcCatalog().settings.car_rental !== false, vehicles_count: rentalStore().rentalVehicles.filter((v) => !v.deleted && v.published && v.review.status === 'active').length },
      policy: SVC_POLICY,
    };
  }],
  ['GET', '/neighbour/services/mine', (r) => {
    const me = nbMe(r);
    return { services: svc().services.filter((s) => s.owner === me.key && s.status !== 'removed').map((s) => svcView(s, me)) };
  }],
  ['GET', '/neighbour/services/earnings', (r) => {
    const me = nbMe(r);
    const w = svcWallet(me.key);
    const done = svc().serviceBookings.filter((b) => b.owner === me.key && b.settled_at);
    return {
      balance_rwf: w.balance_rwf, total_earned_rwf: w.total_earned_rwf, min_payout_rwf: 1000, platform_fee_percent: 10,
      bookings: done.map((b) => ({ booking_id: b.id, reference: b.reference, service_name: b.name, status: b.status, price_rwf: b.price_rwf, fee_rwf: b.fee_rwf || 0, provider_earning_rwf: b.provider_earning_rwf, platform_fee_rwf: b.platform_fee_rwf, settled_at: b.settled_at })),
      payouts: w.payouts,
    };
  }],
  ['POST', '/neighbour/services/payouts', (r) => {
    const me = nbMe(r);
    const w = svcWallet(me.key);
    const amount = Number(r.body?.amount_rwf);
    if (!Number.isInteger(amount) || amount < 1000) fail(400, 'Ask for at least 1000 RWF.');
    if (!r.body?.phone) fail(400, 'Enter the mobile money number to be paid on.');
    if (amount > w.balance_rwf) fail(409, `Your balance is ${w.balance_rwf} RWF.`, 'INSUFFICIENT_BALANCE');
    w.balance_rwf -= amount;
    const payout = { id: nextId('nbw'), amount_rwf: amount, status: 'processing', phone: r.body.phone, reference: '', failure_reason: '', created_at: nowIso(), processed_at: null, owner: me.key, name: me.display_name };
    w.payouts.unshift(payout);
    return { id: payout.id, amount_rwf: amount, status: 'processing', phone: payout.phone };
  }],
  ['GET', '/neighbour/services', (r) => {
    const me = nbMe(r);
    const q = String(r.query.q || '').toLowerCase();
    const items = svc().services
      .filter((s) => s.status === 'active' && !svcHidden(s))
      .filter((s) => !r.query.category || s.category === r.query.category)
      .filter((s) => !r.query.category_name || s.category_name.toLowerCase() === String(r.query.category_name).toLowerCase())
      .filter((s) => !q || `${s.name} ${svcLabel(s)} ${s.description} ${s.location.label}`.toLowerCase().includes(q))
      .map((s) => svcView(s, me));
    return { services: items, meta: { page: 1, limit: 20, total: items.length }, currencies: publicCurrencies(svcCurrencies()) };
  }],
  ['POST', '/neighbour/services', (r) => {
    const me = nbMe(r);
    const cat = svcCatalog();
    if (cat.settings.custom_services === false) fail(403, 'Add services from the list of services for now.', 'CUSTOM_SERVICES_CLOSED');
    if (cat.categories.find((c) => c.key === r.body?.category)?.allow_custom === false) fail(403, 'In this category, add services from the list of services.', 'CUSTOM_SERVICES_CLOSED');
    const s = { status: 'active', ...svcCheck(r.body || {}, { owner: me.key }), id: nextId('nbs'), owner: me.key, review: { status: 'pending', note: '', at: null }, created_at: nowIso() };
    svc().services.unshift(s);
    return { service: svcView(s, me) };
  }],
  ['GET', '/neighbour/services/:id', (r, p) => {
    const me = nbMe(r);
    const s = svcFind(p.id);
    if (s.owner !== me.key && (s.status !== 'active' || svcHidden(s))) fail(404, 'This service is not available.');
    return { service: svcView(s, me), team: svcTeamFor(s).map((t) => ({ id: t.id, name: t.name })), buffer_minutes: svcMenu(s.owner).buffer_minutes, settings: svcSwitches(), policy: SVC_POLICY };
  }],
  ['PUT', '/neighbour/services/:id', (r, p) => {
    const me = nbMe(r);
    const s = svcFind(p.id);
    if (s.owner !== me.key) fail(404, 'Service not found.');
    const next = svcCheck(r.body || {}, s);
    if (next.status === 'active' && s.review?.status === 'paused') fail(403, `KitchenLink paused this service${s.review.note ? `: ${s.review.note}` : '.'} Change it and contact support.`, 'SERVICE_PAUSED_BY_ADMIN');
    Object.assign(s, next);
    return { service: svcView(s, me) };
  }],
  ['DELETE', '/neighbour/services/:id', (r, p) => {
    const me = nbMe(r);
    const s = svcFind(p.id);
    if (s.owner !== me.key) fail(404, 'Service not found.');
    s.status = 'removed';
    return { removed: true };
  }],
  ['GET', '/neighbour/services/:id/slots', (r, p) => {
    nbMe(r);
    const s = svcActive(p.id);
    const today = svcRwanda(Date.now()).date;
    const date = r.query.date || today;
    const minutes = Number(r.query.duration_minutes) || s.duration_minutes;
    const member = r.query.team_member_id || null;
    if (member && !svcTeamFor(s).some((t) => t.id === member)) fail(400, 'Choose someone from the team.');
    return { date, slots: svcSlots(s, date, { minutes, member }), first_date: today, last_date: svcRwanda(Date.now() + 13 * 86400000).date, duration_minutes: minutes };
  }],
  ['POST', '/neighbour/services/:id/bookings', (r, p) => {
    const me = nbMe(r);
    const s = svcActive(p.id);
    if (s.owner === me.key) fail(400, 'You cannot book your own service.');
    // What is booked and its price come from the service's menu, never from the client.
    const priced = svcPrice(s, r.body || {}, { strict: true });
    if (priced.price_status === 'quote') fail(409, 'This service is priced by quotation: send your request and the provider will answer with a price.', 'QUOTE_REQUIRED');
    if (priced.total_rwf < 100) fail(400, 'Choose what you want so the service has a price.');
    if (priced.duration_minutes > 720) fail(400, 'One booking can last up to 12 hours. Book the rest separately.');
    const startsAt = String(r.body?.starts_at || '');
    const team = svcTeamFor(s);
    const wanted = r.body?.team_member_id || null;
    if (wanted && !team.some((t) => t.id === wanted)) fail(400, 'Choose someone from the team.');
    const minutes = priced.duration_minutes;
    const slot = svcSlots(s, svcRwanda(startsAt).date, { minutes, member: wanted }).find((x) => x.starts_at === startsAt);
    if (!slot) fail(409, 'This time is no longer free. Choose another time.', 'SLOT_TAKEN');
    if (!r.body?.phone) fail(400, 'Enter the mobile money number to pay with.');
    const memberId = team.length ? wanted || slot.team_member_ids[0] : '';
    const member = team.find((t) => t.id === memberId) || null;
    const endsAt = new Date(Date.parse(startsAt) + minutes * 60000);
    const { services } = svcBookingServices(s, r.body || {});
    const b = {
      id: nextId('nbb'), reference: `SV-${String(Date.now()).slice(-6)}`, listing_id: s.id, owner: s.owner, customer: me.key, name: services.map((x) => x.name).join(' + '), category_label: svcLabel(s),
      location_label: s.location.label, items: priced.items.map(({ missing, ...item }) => item), subtotal_rwf: priced.subtotal_rwf, discount_rwf: priced.discount_rwf, price_status: priced.price_status,
      price_rwf: priced.total_rwf, duration_minutes: minutes, starts_at: startsAt, ends_at: endsAt.toISOString(),
      block_end: new Date(endsAt.getTime() + (svcMenu(s.owner).buffer_minutes || 0) * 60000).toISOString(),
      team_member: member ? { id: member.id, name: member.name } : null, slot_member: memberId, note: String(r.body.note || ''),
      status: 'confirmed', payment_status: 'paid', paid_rwf: priced.total_rwf, code: String(1000 + Math.floor(Math.random() * 9000)), created_at: nowIso(),
    };
    svc().serviceBookings.unshift(b);
    return { booking: svcBookingView(b, me), payment: { payment_status: 'paid' } };
  }],
  // Car rental (backend CAR_RENTAL.md).
  ['GET', '/neighbour/rentals/vehicles', (r) => {
    const me = nbMe(r);
    rentalOn();
    const q = String(r.query.q || '').toLowerCase();
    const from = Date.parse(r.query.pickup_at || '');
    const to = Date.parse(r.query.return_at || '');
    const items = rentalStore().rentalVehicles
      .filter((v) => !v.deleted && v.published && v.review.status === 'active' && v.status !== 'inactive' && v.owner !== me.key)
      .filter((v) => (!r.query.category || v.category === r.query.category) && (!r.query.transmission || v.transmission === r.query.transmission))
      .filter((v) => !r.query.seats_min || v.seats >= Number(r.query.seats_min))
      .filter((v) => (r.query.driver === 'chauffeur' ? v.options.chauffeur : r.query.driver === 'self' ? v.options.self_drive !== false : true))
      .filter((v) => !r.query.price_max || (rentalCharge(v.tariff, 24)?.amount_rwf ?? Infinity) <= Number(r.query.price_max))
      .filter((v) => !q || `${rentalTitle(v)} ${v.location.label} ${v.description}`.toLowerCase().includes(q))
      .filter((v) => !(from && to && to > from) || (v.status === 'available' && !rentalConflict(v, from, to)))
      .map((v) => rentalVehicleView(v, me));
    return { vehicles: items, meta: { page: 1, limit: 20, total: items.length }, filters: { categories: Object.entries(RENTAL_LABELS).map(([key, label]) => ({ key, label })), transmissions: ['automatic', 'manual'], fuels: ['petrol', 'diesel', 'hybrid', 'electric'] } };
  }],
  ['GET', '/neighbour/rentals/mine', (r) => {
    const me = nbMe(r);
    const s = svcCatalog().settings;
    return {
      vehicles: rentalStore().rentalVehicles.filter((v) => v.owner === me.key && !v.deleted).map((v) => rentalVehicleView(v, me)),
      agreement: rentalAgreementView(rentalStore().rentalAgreements[me.key]),
      settings: { car_rental: s.car_rental !== false, review: s.car_rental_review === true },
      limits: { vehicles: 30, images: 8 },
      choices: { categories: Object.entries(RENTAL_LABELS).map(([key, label]) => ({ key, label })), transmissions: ['automatic', 'manual'], fuels: ['petrol', 'diesel', 'hybrid', 'electric'], fuel_levels: ['empty', 'quarter', 'half', 'three_quarters', 'full'], statuses: ['available', 'maintenance', 'inactive'] },
    };
  }],
  ['PUT', '/neighbour/rentals/agreement', (r) => {
    const me = nbMe(r);
    const b = r.body || {};
    rentalStore().rentalAgreements[me.key] = { terms: String(b.terms || ''), fuel_policy: String(b.fuel_policy || ''), late_return: String(b.late_return || ''), requirements: { ...(b.requirements || {}) }, updated_at: nowIso() };
    return { agreement: rentalAgreementView(rentalStore().rentalAgreements[me.key]) };
  }],
  ['POST', '/neighbour/rentals/vehicles', (r) => {
    const me = nbMe(r);
    rentalOn();
    const v = { ...rentalVehicleBody(r.body || {}), id: nextId('rv'), owner: me.key, images: r.body?.image_base64 ? [{ id: nextId('img'), url: r.body.image_base64 }] : [], blocked: [], review: { status: svcCatalog().settings.car_rental_review ? 'pending' : 'active', note: '', at: null }, created_at: nowIso() };
    rentalStore().rentalVehicles.unshift(v);
    return { vehicle: rentalVehicleView(v, me) };
  }],
  ['GET', '/neighbour/rentals/vehicles/:id', (r, p) => {
    const me = nbMe(r);
    rentalOn();
    const v = rentalVehicle(p.id);
    if (v.owner !== me.key && (!v.published || v.review.status !== 'active')) fail(404, 'Vehicle not found.');
    const busy = [...rentalHolds(v).map((b) => ({ from: b.starts_at, to: b.block_end, reason: 'booked' })), ...v.blocked.filter((b) => Date.parse(b.to) > Date.now()).map((b) => ({ from: b.from, to: b.to, reason: b.reason }))];
    return { vehicle: rentalVehicleView(v, me), agreement: rentalAgreementView(rentalStore().rentalAgreements[v.owner]), busy, policy: { ...SVC_POLICY, lead_minutes: 60, max_days: 90, request_answer_hours: 24 } };
  }],
  ['PUT', '/neighbour/rentals/vehicles/:id', (r, p) => {
    const { me, v } = rentalOwn(r, p.id);
    Object.assign(v, rentalVehicleBody(r.body || {}, v));
    return { vehicle: rentalVehicleView(v, me) };
  }],
  ['DELETE', '/neighbour/rentals/vehicles/:id', (r, p) => {
    const { v } = rentalOwn(r, p.id);
    if (rentalHolds(v).length) fail(409, 'This car has rentals still open. Finish or cancel them first, or set it to "Not offered".', 'VEHICLE_HAS_RENTALS');
    v.deleted = true;
    return { ok: true };
  }],
  ['POST', '/neighbour/rentals/vehicles/:id/images', (r, p) => {
    const { me, v } = rentalOwn(r, p.id);
    if (!r.body?.image_base64) fail(400, 'Choose a photo.');
    if (v.images.length >= 8) fail(409, 'A car can have up to 8 photos.', 'TOO_MANY_IMAGES');
    v.images.push({ id: nextId('img'), url: r.body.image_base64 });
    return { vehicle: rentalVehicleView(v, me) };
  }],
  ['DELETE', '/neighbour/rentals/vehicles/:id/images/:imageId', (r, p) => {
    const { me, v } = rentalOwn(r, p.id);
    v.images = v.images.filter((i) => i.id !== p.imageId);
    return { vehicle: rentalVehicleView(v, me) };
  }],
  ['POST', '/neighbour/rentals/vehicles/:id/blocks', (r, p) => {
    const { me, v } = rentalOwn(r, p.id);
    const from = Date.parse(r.body?.from); const to = Date.parse(r.body?.to);
    if (!(to > from)) fail(400, 'The end must be after the start.');
    if (rentalHolds(v).some((b) => Date.parse(b.starts_at) < to && Date.parse(b.block_end) > from)) fail(409, 'The car is booked then. Cancel that rental first or choose other dates.', 'VEHICLE_TAKEN');
    v.blocked.push({ id: nextId('blk'), from: new Date(from).toISOString(), to: new Date(to).toISOString(), reason: r.body?.reason === 'unavailable' ? 'unavailable' : 'maintenance', note: String(r.body?.note || '') });
    return { vehicle: rentalVehicleView(v, me) };
  }],
  ['DELETE', '/neighbour/rentals/vehicles/:id/blocks/:blockId', (r, p) => {
    const { me, v } = rentalOwn(r, p.id);
    v.blocked = v.blocked.filter((b) => b.id !== p.blockId);
    return { vehicle: rentalVehicleView(v, me) };
  }],
  ['POST', '/neighbour/rentals/vehicles/:id/price', (r, p) => {
    nbMe(r);
    const v = rentalVehicle(p.id);
    const from = Date.parse(r.body?.pickup_at); const to = Date.parse(r.body?.return_at);
    if (!(to > from)) return { price: null, available: false, unavailable_reason: 'Choose when you collect the car and when you bring it back.' };
    const reason = v.status !== 'available' ? 'This car is not available right now.' : rentalConflict(v, from, to);
    return { price: rentalPrice(v, r.body || {}), available: !reason, unavailable_reason: reason };
  }],
  ['POST', '/neighbour/rentals/vehicles/:id/bookings', (r, p) => {
    const me = nbMe(r);
    rentalOn();
    const v = rentalVehicle(p.id);
    const body = r.body || {};
    if (v.owner === me.key) fail(400, 'You cannot rent your own car.');
    const from = Date.parse(body.pickup_at); const to = Date.parse(body.return_at);
    if (!(from > Date.now() + 3600000)) fail(400, 'Choose a pickup time at least 60 minutes from now.');
    if (!(to > from)) fail(400, 'The return must be after the pickup.');
    const priced = rentalPrice(v, body);
    const err = Object.values(priced.errors)[0];
    if (err) fail(400, err);
    if (body.accept_agreement !== true) fail(400, 'Read and accept the rental agreement first.');
    const agreement = rentalAgreementView(rentalStore().rentalAgreements[v.owner]);
    const d = body.driver_details || {};
    if (body.driver !== 'chauffeur' && !String(d.name || '').trim()) fail(400, 'Enter the driver\'s name.');
    if (body.driver !== 'chauffeur' && agreement.requirements.min_age && !(Number(d.age) >= agreement.requirements.min_age)) fail(400, `The driver must be at least ${agreement.requirements.min_age}.`);
    if (!body.phone) fail(400, 'Enter the mobile money number to pay with.');
    const reason = rentalConflict(v, from, to);
    if (reason) fail(409, reason, 'VEHICLE_TAKEN');
    const instant = v.instant_booking;
    const b = {
      id: nextId('nbb'), kind: 'rental', vehicle_id: v.id, reference: `SV-${String(Date.now()).slice(-6)}`, owner: v.owner, customer: me.key, name: rentalTitle(v), location_label: v.location.label,
      price_rwf: priced.total_rwf, duration_minutes: Math.round((to - from) / 60000), starts_at: new Date(from).toISOString(), ends_at: new Date(to).toISOString(), block_end: new Date(to + v.buffer_minutes * 60000).toISOString(),
      status: instant ? 'confirmed' : 'requested', payment_status: instant ? 'paid' : 'unpaid', paid_rwf: instant ? priced.total_rwf : 0, code: String(1000 + Math.floor(Math.random() * 9000)),
      expires_at: new Date(Math.min(Date.now() + 86400000, from)).toISOString(), note: String(body.note || ''), created_at: nowIso(),
      rental: {
        vehicle: { id: v.id, title: rentalTitle(v), brand: v.brand, model: v.model, year: v.year, category: v.category, transmission: v.transmission, fuel: v.fuel, seats: v.seats, image_url: v.images[0]?.url || '', registration: v.registration },
        hours: priced.hours, days: priced.days, driver: body.driver === 'chauffeur' ? 'chauffeur' : 'self', handover: body.handover || 'pickup', handover_address: String(body.handover_address || ''), insurance: priced.insurance, extras: body.extras || [],
        lines: priced.lines, charges_rwf: priced.charges_rwf, deposit_rwf: priced.deposit_rwf, included_km: priced.included_km, extra_km_rwf: priced.extra_km_rwf,
        agreement: { ...agreement, accepted_at: nowIso() }, driver_details: d, photos: [], pickup: null, return: null, extra_charges: [], extra_charges_rwf: 0, charges_status: null, dispute: null, deposit_refund_rwf: null,
      },
    };
    svc().serviceBookings.unshift(b);
    return { booking: rentalBookingView(b, me), payment: instant ? { payment_status: 'paid' } : null };
  }],
  ['POST', '/neighbour/rentals/bookings/:id/accept', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.owner !== me.key || b.kind !== 'rental') fail(404, 'Rental not found.');
    if (b.status !== 'requested') fail(409, 'This request was already answered.', 'INVALID_TRANSITION');
    Object.assign(b, { status: 'pending_payment', expires_at: new Date(Date.now() + 2 * 3600000).toISOString() });
    return { booking: rentalBookingView(b, me) };
  }],
  ['POST', '/neighbour/rentals/bookings/:id/photos', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.owner !== me.key || b.kind !== 'rental') fail(404, 'Rental not found.');
    if (!r.body?.image_base64) fail(400, 'Choose a photo.');
    b.rental.photos.push({ id: nextId('ph'), stage: r.query.stage === 'return' ? 'return' : 'pickup', url: r.body.image_base64, at: nowIso() });
    return { booking: rentalBookingView(b, me) };
  }],
  ['POST', '/neighbour/rentals/bookings/:id/handover', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.owner !== me.key || b.kind !== 'rental') fail(404, 'Rental not found.');
    if (b.status !== 'confirmed') fail(409, 'Hand over the car once the rental is paid and confirmed.', 'INVALID_TRANSITION');
    if (String(r.body?.code || '') !== b.code) fail(400, 'That code is not right. Ask the customer for the code in their booking.');
    b.rental.pickup = { at: nowIso(), mileage_km: Number(r.body.mileage_km), fuel_level: r.body.fuel_level, condition: r.body.condition || '', damage: r.body.damage || '', photos: b.rental.photos.filter((x) => x.stage === 'pickup').map((x) => x.url) };
    b.status = 'active';
    return { booking: rentalBookingView(b, me) };
  }],
  ['POST', '/neighbour/rentals/bookings/:id/return', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.owner !== me.key || b.kind !== 'rental') fail(404, 'Rental not found.');
    if (b.status !== 'active') fail(409, 'Only a car that is out can be returned.', 'INVALID_TRANSITION');
    const km = Number(r.body?.mileage_km);
    const start = b.rental.pickup?.mileage_km || 0;
    if (!(km >= start)) fail(400, `The mileage can't be lower than at pickup (${start} km).`);
    const charges = (r.body?.charges || []).map((c) => ({ id: nextId('chg'), label: c.label, amount_rwf: Number(c.amount_rwf), note: c.note || '', kind: 'provider' }));
    const over = b.rental.included_km ? km - start - b.rental.included_km : 0;
    if (over > 0 && b.rental.extra_km_rwf) charges.unshift({ id: nextId('chg'), label: `Extra mileage: ${over} km × ${rentalFmt(b.rental.extra_km_rwf)}`, amount_rwf: over * b.rental.extra_km_rwf, note: '', kind: 'mileage' });
    const total = charges.reduce((s, c) => s + c.amount_rwf, 0);
    if (total > b.rental.deposit_rwf) fail(400, `Extra charges are taken from the deposit, so they can be at most ${rentalFmt(b.rental.deposit_rwf)}. Settle anything more with the customer directly.`);
    Object.assign(b.rental, { return: { at: nowIso(), mileage_km: km, fuel_level: r.body.fuel_level, condition: r.body.condition || '', damage: r.body.damage || '', photos: b.rental.photos.filter((x) => x.stage === 'return').map((x) => x.url) }, extra_charges: charges, extra_charges_rwf: total, charges_status: total ? 'pending' : 'none' });
    b.status = 'returned';
    b.block_end = new Date(Date.now() + 2 * 3600000).toISOString();
    if (!total) rentalSettle(b, 0, 'none');
    return { booking: rentalBookingView(b, me) };
  }],
  ['POST', '/neighbour/rentals/bookings/:id/charges', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.customer !== me.key || b.kind !== 'rental') fail(404, 'Rental not found.');
    if (b.status !== 'returned' || b.rental.charges_status !== 'pending') fail(409, 'There are no charges waiting for your answer.', 'INVALID_TRANSITION');
    if (r.body?.decision === 'accept') rentalSettle(b, b.rental.extra_charges_rwf, 'accepted');
    else if (r.body?.decision === 'dispute') {
      if (String(r.body.note || '').trim().length < 3) fail(400, 'Say what you disagree with.');
      Object.assign(b.rental, { charges_status: 'disputed', dispute: { note: r.body.note, at: nowIso() } });
    } else fail(400, 'Accept the charges or dispute them.');
    return { booking: rentalBookingView(b, me) };
  }],
  ['GET', '/neighbour/bookings', (r) => {
    const me = nbMe(r);
    const as = r.query.as === 'provider' ? 'provider' : 'customer';
    const items = svc().serviceBookings
      .filter((b) => (as === 'provider' ? b.owner === me.key : b.customer === me.key))
      .filter((b) => (r.query.kind === 'rental' ? b.kind === 'rental' : r.query.kind === 'service' ? b.kind !== 'rental' : true))
      .filter((b) => (r.query.when === 'upcoming' ? SVC_OPEN.includes(b.status) : r.query.when === 'past' ? !SVC_OPEN.includes(b.status) : true))
      .map((b) => svcBookingView(b, me));
    return { bookings: items, meta: { page: 1, limit: 20, total: items.length }, policy: SVC_POLICY };
  }],
  ['GET', '/neighbour/bookings/:id', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    return { booking: svcBookingView(b, me), policy: SVC_POLICY };
  }],
  ['POST', '/neighbour/bookings/:id/pay', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.kind === 'rental' && b.status === 'pending_payment') Object.assign(b, { status: 'confirmed', payment_status: 'paid', paid_rwf: b.price_rwf });
    return { booking: svcBookingView(b, me), payment: { payment_status: b.payment_status } };
  }],
  ['POST', '/neighbour/bookings/:id/payment/check', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    return { booking: svcBookingView(b, me) };
  }],
  ['POST', '/neighbour/bookings/:id/cancel', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (!SVC_OPEN.includes(b.status)) fail(409, 'This booking can no longer be cancelled.', 'INVALID_TRANSITION');
    const by = b.customer === me.key ? 'customer' : 'provider';
    const held = svcHeld(b);
    const fee = by === 'customer' ? Math.min(svcFee(b), held) : 0;
    if (fee) { svcCredit(b, fee); b.fee_rwf = fee; }
    const refund = held - fee;
    b.refunded_rwf = (b.refunded_rwf || 0) + refund;
    (b.adjustments || []).forEach((a) => { if (a.status === 'pending') a.status = 'closed'; });
    Object.assign(b, { status: 'cancelled', cancelled_by: by, cancel_reason: String(r.body?.reason || '') });
    return { booking: svcBookingView(b, me), fee_rwf: fee, refund_rwf: refund };
  }],
  ['POST', '/neighbour/bookings/:id/complete', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.kind === 'rental') fail(409, 'A rental is finished by recording the car\'s return.', 'INVALID_TRANSITION');
    if (b.status !== 'confirmed') fail(409, 'Only a paid, confirmed booking can be finished.', 'INVALID_TRANSITION');
    if (svcPendingAdj(b)) fail(409, 'A change of price is waiting for the customer. Answer it before finishing the booking.', 'ADJUSTMENT_PENDING');
    if (b.owner === me.key && String(r.body?.code || '') !== b.code) fail(400, 'That code is not right. Ask the customer for the code in their booking.');
    b.status = 'completed';
    svcCredit(b, svcHeld(b));
    return { booking: svcBookingView(b, me) };
  }],
  ['POST', '/neighbour/services/:id/quote-requests', (r, p) => {
    const me = nbMe(r);
    const s = svcActive(p.id);
    if (s.owner === me.key) fail(400, 'You cannot ask your own service for a price.');
    if ((s.pricing?.model || 'FIXED') !== 'QUOTATION') fail(400, 'This service has a price: book it directly.');
    if (svcSwitches().quotations === false) fail(403, 'Quotations are closed for now. Try again later.', 'QUOTATIONS_CLOSED');
    const priced = svcPrice(s, { selection: r.body?.selection || {} }, { strict: true });
    if (svc().serviceBookings.filter((b) => b.customer === me.key && ['quote_requested', 'quoted'].includes(b.status)).length >= 5) fail(409, 'You are waiting for several prices already. Wait for an answer or withdraw one first.', 'TOO_MANY_QUOTES');
    const startsAt = String(r.body?.starts_at || '');
    if (!svcSlots(s, svcRwanda(startsAt).date, { minutes: s.duration_minutes }).some((x) => x.starts_at === startsAt)) fail(409, 'This time is no longer free. Choose another time.', 'SLOT_TAKEN');
    const b = {
      id: nextId('nbb'), reference: `SV-${String(Date.now()).slice(-6)}`, listing_id: s.id, owner: s.owner, customer: me.key, name: s.name, category_label: svcLabel(s),
      location_label: s.location.label, items: priced.items.map(({ missing, ...item }) => item), subtotal_rwf: 0, price_status: 'quote', price_rwf: 0,
      duration_minutes: s.duration_minutes, starts_at: startsAt, ends_at: new Date(Date.parse(startsAt) + s.duration_minutes * 60000).toISOString(),
      team_member: null, slot_member: '', note: String(r.body?.note || ''), status: 'quote_requested', payment_status: 'unpaid', paid_rwf: 0,
      code: String(1000 + Math.floor(Math.random() * 9000)), quote: { requested_at: nowIso() }, created_at: nowIso(),
    };
    svc().serviceBookings.unshift(b);
    return { booking: svcBookingView(b, me) };
  }],
  ['POST', '/neighbour/bookings/:id/quote', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.owner !== me.key) fail(404, 'Booking not found.');
    if (!['quote_requested', 'quoted'].includes(b.status)) fail(409, 'This request can no longer be priced.', 'INVALID_TRANSITION');
    const price = Number(r.body?.price_rwf);
    const minutes = Number(r.body?.duration_minutes);
    const days = r.body?.valid_days == null ? 3 : Number(r.body.valid_days);
    if (!Number.isInteger(price) || price < 100 || price > 5000000) fail(400, 'Enter a price from 100 to 5000000 RWF.');
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 720 || minutes % 5) fail(400, 'Choose how long the job takes.');
    if (!Number.isInteger(days) || days < 1 || days > 14) fail(400, 'The price can stay valid for 1 to 14 days.');
    b.quote = { ...b.quote, price_rwf: price, duration_minutes: minutes, message: String(r.body?.message || '').slice(0, 300), valid_until: new Date(Date.now() + days * 86400000).toISOString(), sent_at: nowIso() };
    b.status = 'quoted';
    return { booking: svcBookingView(b, me) };
  }],
  ['POST', '/neighbour/bookings/:id/accept-quote', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.customer !== me.key) fail(404, 'Booking not found.');
    if (b.status === 'quoted' && Date.parse(b.quote.valid_until) < Date.now()) { b.status = 'expired'; fail(409, 'This price is no longer valid. Ask the provider for a new one.', 'QUOTE_EXPIRED'); }
    if (b.status !== 'quoted') fail(409, b.status === 'quote_requested' ? 'The provider has not sent a price yet.' : 'This quotation is already answered.', 'INVALID_TRANSITION');
    if (!r.body?.phone) fail(400, 'Enter the mobile money number to pay with.');
    const s = svcFind(b.listing_id);
    const { price_rwf: price, duration_minutes: minutes } = b.quote;
    if (!svcSlots(s, svcRwanda(b.starts_at).date, { minutes }).some((x) => x.starts_at === b.starts_at)) fail(409, 'This time is no longer free for the whole job. Message the provider to agree on another time.', 'SLOT_TAKEN');
    const ends = new Date(Date.parse(b.starts_at) + minutes * 60000);
    b.items = [{ ...(b.items?.[0] || {}), lines: [{ kind: 'quote', id: 'quote', name: 'Quotation', quantity: 1, unit_price_rwf: price, amount_rwf: price, minutes }], subtotal_rwf: price, duration_minutes: minutes, price_status: 'quoted' }];
    Object.assign(b, { status: 'confirmed', payment_status: 'paid', price_rwf: price, subtotal_rwf: price, paid_rwf: price, price_status: 'quoted', duration_minutes: minutes, ends_at: ends.toISOString(), block_end: new Date(ends.getTime() + (svcMenu(s.owner).buffer_minutes || 0) * 60000).toISOString() });
    b.quote.accepted_at = nowIso();
    return { booking: svcBookingView(b, me), payment: { payment_status: 'paid' } };
  }],
  ['POST', '/neighbour/bookings/:id/adjustments', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.owner !== me.key) fail(404, 'Booking not found.');
    if (b.status !== 'confirmed' || b.settled_at) fail(409, 'You can change the price of a paid booking until it is finished.', 'INVALID_TRANSITION');
    const reason = String(r.body?.reason || '').trim().slice(0, 300);
    const price = Number(r.body?.price_rwf);
    if (!reason) fail(400, 'Say why the price changes: the customer sees it.');
    if (!Number.isInteger(price) || price < 100 || price > 5000000) fail(400, 'Enter a price from 100 to 5000000 RWF.');
    if (price === b.price_rwf) fail(400, 'That is the price already.');
    if (svcPendingAdj(b)) fail(409, 'A change of price is already waiting for the customer.', 'ADJUSTMENT_PENDING');
    b.adjustments = [...(b.adjustments || []), { id: nextId('adj'), from_rwf: b.price_rwf, to_rwf: price, reason, status: 'pending', created_at: nowIso(), answered_at: null }];
    return { booking: svcBookingView(b, me) };
  }],
  ['POST', '/neighbour/bookings/:id/adjustments/:adjustmentId/answer', (r, p) => {
    const { me, b } = svcBooking(r, p.id);
    if (b.customer !== me.key) fail(404, 'Booking not found.');
    const a = (b.adjustments || []).find((x) => x.id === p.adjustmentId) || fail(404, 'Price change not found.');
    if (a.status !== 'pending' || b.status !== 'confirmed') fail(409, 'This price change is already answered.', 'INVALID_TRANSITION');
    const decision = r.body?.decision;
    if (!['accept', 'decline'].includes(decision)) fail(400, 'Accept or decline the new price.');
    a.answered_at = nowIso();
    if (decision === 'decline') { a.status = 'declined'; return { booking: svcBookingView(b, me) }; }
    const diff = a.to_rwf - a.from_rwf;
    a.status = 'accepted';
    b.price_rwf = a.to_rwf;
    b.subtotal_rwf = a.to_rwf;
    if (b.price_status === 'estimated') b.price_status = 'confirmed';
    if (diff < 0) { b.refunded_rwf = (b.refunded_rwf || 0) - diff; return { booking: svcBookingView(b, me), refund_rwf: -diff }; }
    b.paid_rwf += diff;
    return { booking: svcBookingView(b, me), payment: { payment_status: 'paid' } };
  }],
  ['GET', '/admin/neighbour/service-catalog', (r) => {
    admin(r);
    const cat = svcCatalog();
    return { categories: cat.categories.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)).map((c) => svcCategoryView(c)), templates: cat.templates.map(svcTemplateView), settings: cat.settings, pricing_models: SVC_MODELS };
  }],
  ['POST', '/admin/neighbour/service-categories', (r) => {
    admin(r);
    const b = r.body || {};
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(String(b.key || ''))) fail(400, 'Give the category a short key: small letters, numbers and _ (for example tailoring).');
    if (b.key === 'other' || svcCatalog().categories.some((c) => c.key === b.key)) fail(409, 'A category with this key already exists.', 'CATEGORY_EXISTS');
    if (String(b.name || '').trim().length < 2) fail(400, 'Name the category.');
    const c = { key: b.key, name: String(b.name).trim(), icon: b.icon || '', description: b.description || '', sort: Number(b.sort) || 100, active: b.active !== false, allow_custom: b.allow_custom !== false, pricing_models: (b.pricing_models || []).filter((m) => SVC_MODELS.includes(m)) };
    svcCatalog().categories.push(c);
    return { category: svcCategoryView(c) };
  }],
  ['PUT', '/admin/neighbour/service-categories/:key', (r, p) => {
    admin(r);
    const c = svcCatalog().categories.find((x) => x.key === p.key) || fail(404, 'Category not found.');
    const b = r.body || {};
    if (b.name !== undefined && String(b.name).trim().length < 2) fail(400, 'Name the category.');
    for (const k of ['name', 'icon', 'description', 'sort', 'active', 'allow_custom']) if (b[k] !== undefined) c[k] = k === 'sort' ? Number(b[k]) || 0 : b[k];
    if (b.pricing_models !== undefined) {
      const models = b.pricing_models.filter((m) => SVC_MODELS.includes(m));
      if (!models.length) fail(400, 'Allow at least one way of pricing.');
      c.pricing_models = models;
    }
    return { category: svcCategoryView(c) };
  }],
  ['POST', '/admin/neighbour/service-templates', (r) => {
    admin(r);
    const b = r.body || {};
    if (!svcCatalog().categories.some((c) => c.key === b.category)) fail(400, 'Choose a category.');
    if (String(b.name || '').trim().length < 2) fail(400, 'Give the service a name.');
    const config = parseServiceConfig(b, null);
    const t = {
      option_groups: [], add_ons: [], quantities: [], requirements: [], ...config,
      id: nextId('svt'), key: `${b.category}.${String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`, category_key: b.category,
      name: String(b.name).trim(), description: b.description || '', duration_minutes: config.pricing?.model === 'DURATION' ? Math.min(...config.pricing.durations.map((d) => d.minutes)) : Number(b.duration_minutes) || 30,
      sort: Number(b.sort) || 100, active: b.active !== false, version: 1,
    };
    const base = t.key.slice(0, 50);
    for (let i = 2; svcCatalog().templates.some((x) => x.key === t.key); i += 1) t.key = `${base}_${i}`;
    svcCatalog().templates.push(t);
    return { template: svcTemplateView(t) };
  }],
  ['PUT', '/admin/neighbour/service-templates/:id', (r, p) => {
    admin(r);
    const t = svcCatalog().templates.find((x) => x.id === p.id) || fail(404, 'Template not found.');
    const b = r.body || {};
    const config = parseServiceConfig(b, t);
    const changed = ['pricing', 'option_groups', 'add_ons', 'quantities', 'requirements', 'duration_minutes', 'name'].some((k) => b[k] !== undefined);
    Object.assign(t, config);
    for (const k of ['name', 'description', 'sort', 'active']) if (b[k] !== undefined) t[k] = b[k];
    if (b.category !== undefined) t.category_key = b.category;
    if (b.duration_minutes !== undefined) t.duration_minutes = Number(b.duration_minutes) || t.duration_minutes;
    if (t.pricing?.model === 'DURATION') t.duration_minutes = Math.min(...t.pricing.durations.map((d) => d.minutes));
    if (changed) t.version = (t.version || 1) + 1;
    return { template: svcTemplateView(t) };
  }],
  ['PUT', '/admin/neighbour/service-settings', (r) => {
    admin(r);
    const s = svcCatalog().settings;
    for (const k of ['custom_services', 'quotations', 'multi_service', 'teams', 'discounts', 'car_rental', 'car_rental_review']) if (r.body?.[k] !== undefined) s[k] = Boolean(r.body[k]);
    if (r.body?.currencies !== undefined) {
      const parsed = parseCurrencies(r.body.currencies, s.currencies || [], new Date());
      if (parsed.error) fail(400, 'Check the currencies.', 'VALIDATION_ERROR', parsed.error);
      s.currencies = parsed.value.map((c) => ({ ...c, updated_at: new Date(c.updated_at).toISOString() }));
    }
    return { settings: s };
  }],
  ['GET', '/admin/neighbour/custom-services', (r) => {
    admin(r);
    const items = svc().services
      .filter((s) => s.status !== 'removed' && !s.template_key)
      .filter((s) => !r.query.review || (s.review?.status || 'pending') === r.query.review)
      .map((s) => ({ ...svcView(s, null), review: { status: s.review?.status || 'pending', note: s.review?.note || '', at: s.review?.at || null } }));
    return { services: items, meta: { page: 1, limit: 50, total: items.length } };
  }],
  ['POST', '/admin/neighbour/custom-services/:id/review', (r, p) => {
    admin(r);
    const s = svcFind(p.id);
    const decision = r.body?.decision;
    if (!['keep', 'pause'].includes(decision)) fail(400, 'Choose keep or pause.');
    const note = String(r.body?.note || '').trim();
    if (decision === 'pause' && note.length < 3) fail(400, 'Say why the service is paused: the provider sees it.');
    s.review = { status: decision === 'keep' ? 'kept' : 'paused', note: decision === 'pause' ? note : '', at: nowIso() };
    if (decision === 'pause' && s.status === 'active') s.status = 'paused';
    return { service: { ...svcView(s, null), review: s.review } };
  }],
  ['GET', '/admin/neighbour/service-bookings', (r) => {
    admin(r);
    const items = svc().serviceBookings.filter((b) => !r.query.status || b.status === r.query.status)
      .filter((b) => (r.query.kind === 'rental' ? b.kind === 'rental' : r.query.kind === 'service' ? b.kind !== 'rental' : true))
      .filter((b) => r.query.disputed !== 'true' || b.rental?.charges_status === 'disputed').map((b) => ({ ...svcBookingView(b, { key: '' }), role: 'admin', provider_earning_rwf: b.provider_earning_rwf || 0, platform_fee_rwf: b.platform_fee_rwf || 0 }));
    return { items, meta: { page: 1, limit: 50, total: items.length } };
  }],
  ['GET', '/admin/neighbour/rentals/vehicles', (r) => {
    admin(r);
    const q = String(r.query.q || '').toLowerCase();
    const items = rentalStore().rentalVehicles.filter((v) => !v.deleted)
      .filter((v) => !r.query.review || v.review.status === r.query.review)
      .filter((v) => !q || `${rentalTitle(v)} ${v.registration} ${v.location.label}`.toLowerCase().includes(q))
      .map((v) => ({ ...rentalVehicleView(v, null), rentals_count: svc().serviceBookings.filter((b) => b.vehicle_id === v.id).length, created_at: v.created_at }));
    const s = svcCatalog().settings;
    return { items, meta: { page: 1, limit: 50, total: items.length }, settings: { car_rental: s.car_rental !== false, car_rental_review: s.car_rental_review === true } };
  }],
  ['POST', '/admin/neighbour/rentals/vehicles/:id/review', (r, p) => {
    admin(r);
    const v = rentalVehicle(p.id);
    const decision = r.body?.decision;
    if (!['activate', 'pause'].includes(decision)) fail(400, 'Choose activate or pause.');
    const note = String(r.body?.note || '').trim();
    if (decision === 'pause' && note.length < 3) fail(400, 'Say why the vehicle is paused: the owner sees it.');
    v.review = { status: decision === 'activate' ? 'active' : 'paused', note, at: nowIso() };
    return { vehicle: rentalVehicleView(v, null) };
  }],
  ['POST', '/admin/neighbour/rentals/bookings/:id/resolve', (r, p) => {
    admin(r);
    const b = svc().serviceBookings.find((x) => x.id === p.id && x.kind === 'rental') || fail(404, 'Rental not found.');
    if (b.status !== 'returned' || !['pending', 'disputed'].includes(b.rental.charges_status)) fail(409, 'There are no charges to settle on this rental.', 'INVALID_TRANSITION');
    const amount = Number(r.body?.charges_rwf);
    if (!Number.isInteger(amount) || amount < 0 || amount > b.rental.extra_charges_rwf) fail(400, `At most the charges asked for (${rentalFmt(b.rental.extra_charges_rwf)}).`);
    const note = String(r.body?.note || '').trim();
    if (note.length < 3) fail(400, 'Say why: both sides see it.');
    rentalSettle(b, amount, 'resolved', note);
    return { booking: { ...rentalBookingView(b, { key: '' }), role: 'admin' } };
  }],
  ['GET', '/admin/neighbour/service-payouts', (r) => {
    admin(r);
    const items = Object.values(svc().serviceWallets).flatMap((w) => w.payouts)
      .filter((w) => !r.query.status || w.status === r.query.status)
      .map((w) => ({ ...w, provider: { handle: null, display_name: w.name, balance_rwf: svcWallet(w.owner).balance_rwf } }));
    return { items };
  }],
  ['POST', '/admin/neighbour/service-payouts/:id/complete', (r, p) => {
    admin(r);
    const w = Object.values(svc().serviceWallets).flatMap((x) => x.payouts).find((x) => x.id === p.id && x.status === 'processing') || fail(409, 'This payout is not waiting to be sent.');
    if (!r.body?.reference) fail(400, 'Enter the transfer reference (e.g. the MoMo transaction id).');
    Object.assign(w, { status: 'completed', reference: r.body.reference, processed_at: nowIso() });
    return { payout: { id: w.id, status: w.status, reference: w.reference } };
  }],
  ['POST', '/admin/neighbour/service-payouts/:id/fail', (r, p) => {
    admin(r);
    const w = Object.values(svc().serviceWallets).flatMap((x) => x.payouts).find((x) => x.id === p.id && x.status === 'processing') || fail(409, 'This payout is not waiting to be sent.');
    if (!r.body?.reason) fail(400, 'Say why the payout failed.');
    Object.assign(w, { status: 'failed', failure_reason: r.body.reason, processed_at: nowIso() });
    svcWallet(w.owner).balance_rwf += w.amount_rwf;
    return { payout: { id: w.id, status: w.status } };
  }],
];
const neighbourRoutes = [
  ['GET', '/neighbour/me', (r) => {
    const p = nbMe(r);
    return { profile: { handle: p.handle, display_name: p.display_name, username: p.username, services: p.services || [], discoverable: p.discoverable, show_online: p.show_online, restricted_until: null } };
  }],
  ['PUT', '/neighbour/me', (r) => {
    const p = nbMe(r);
    const b = r.body || {};
    if (b.display_name !== undefined) {
      const name = String(b.display_name).trim();
      if (name.length < 2 || name.length > 40) fail(400, 'Your name must be 2 to 40 characters.');
      p.display_name = name;
    }
    if (b.username !== undefined) {
      const u = String(b.username || '').trim().toLowerCase();
      if (u && !/^[a-z0-9_][a-z0-9_.]{2,19}$/.test(u)) fail(400, 'Usernames are 3 to 20 letters, numbers, _ or dots.');
      if (u && nb().people.some((x) => x.username === u)) fail(409, 'Someone already has this username.', 'USERNAME_TAKEN');
      p.username = u || null;
    }
    if (b.services !== undefined) {
      const list = (Array.isArray(b.services) ? b.services : String(b.services || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
      if (list.length > 5) fail(400, 'Add at most 5 services.');
      p.services = list;
    }
    if (typeof b.discoverable === 'boolean') p.discoverable = b.discoverable;
    if (typeof b.show_online === 'boolean') p.show_online = b.show_online;
    return { profile: { handle: p.handle, display_name: p.display_name, username: p.username, services: p.services || [], discoverable: p.discoverable, show_online: p.show_online, restricted_until: null } };
  }],
  ['GET', '/neighbour/people', (r) => {
    nbMe(r);
    const q = String(r.query.q || '').trim().toLowerCase().replace(/^@/, '');
    // No name typed: everyone who can be found.
    if (q.length === 1) fail(400, 'Type at least 2 letters of a name.');
    // provides=1: "Other services", people offering a service (searchable by service).
    const providers = String(r.query.provides || '') === '1';
    const people = nb().people.filter((p) => p.discoverable && !nbBlocked(p.key)
      && (!providers || (p.services || []).length)
      && (!q || p.display_name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || p.display_name.toLowerCase().startsWith(q) || (p.username || '').startsWith(q)
        || (providers && (p.services || []).some((x) => x.toLowerCase().includes(q)))));
    return { people: people.map(nbPublic), meta: { page: 1, limit: 20, has_more: false, everyone: !q, providers } };
  }],
  ['GET', '/neighbour/unread-count', (r) => {
    nbMe(r);
    return { unread_count: nb().chats.filter((c) => !c.archived).reduce((sum, c) => sum + c.unread, 0) };
  }],
  ['GET', '/neighbour/conversations', (r) => {
    nbMe(r);
    const filter = r.query.filter || 'all';
    const q = String(r.query.q || '').toLowerCase();
    let items = [];
    if (!r.query.category || r.query.category === 'direct') {
      items = nb().chats.filter((c) => c.messages.length && (filter === 'archived' ? c.archived : !c.archived)).map(nbItem);
    }
    if (!r.query.category || r.query.category === 'group') {
      items = items.concat(nb().groups.filter((g) => (filter === 'archived' ? g.archived : !g.archived)).map(nbGroupItem));
    }
    if (filter === 'unread') items = items.filter((i) => i.unread_count > 0);
    if (q) items = items.filter((i) => `${i.title} ${i.last_message_preview}`.toLowerCase().includes(q));
    items.sort((a, b) => new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0));
    return { conversations: items, unread_count: items.reduce((s, i) => s + i.unread_count, 0), meta: { page: 1, limit: 30, total: items.length, has_more: false } };
  }],
  ['POST', '/neighbour/conversations', (r) => {
    nbMe(r);
    const person = nb().people.find((p) => p.handle === r.body.handle || p.username === r.body.handle) || fail(404, 'We couldn\'t find this person.', 'PERSON_NOT_FOUND');
    if (nbBlocked(person.key)) fail(403, 'You blocked this person. Unblock them to send a message.', 'NEIGHBOUR_BLOCKED');
    let chat = nb().chats.find((c) => c.b === person.key);
    if (!chat) {
      chat = { id: nextId('nbc'), a: 'me', b: person.key, unread: 0, archived: false, messages: [] };
      nb().chats.push(chat);
    }
    return neighbourConversation(chat, r.query);
  }],
  ['GET', '/neighbour/conversations/:id', (r, p) => {
    nbMe(r);
    return neighbourConversation(nbChat(p.id), r.query);
  }],
  ['POST', '/neighbour/conversations/:id/messages', (r, p) => {
    nbMe(r);
    const chat = nbChat(p.id);
    if (chat.b && nbBlocked(chat.b)) fail(403, 'You blocked this person. Unblock them to send a message.', 'NEIGHBOUR_BLOCKED');
    const isForm = typeof FormData !== 'undefined' && r.body instanceof FormData;
    const body = String((isForm ? r.body.get('body') : r.body.body) || '').trim();
    const file = isForm ? r.body.get('file') : null;
    if (!body && !file) fail(400, 'Write a message first.');
    const message = {
      id: nextId('nbm'), from: 'me', body, created_at: nowIso(),
      kind: file ? nbFileKind(file) : 'text',
      attachment: file ? { name: file.name || 'File', type: file.type, size: file.size } : null,
    };
    chat.messages.push(message);
    chat.archived = false;
    return { message: nbMessage(chat, message) };
  }],
  ['POST', '/neighbour/conversations/:id/read', (r, p) => {
    nbMe(r);
    nbChat(p.id).unread = 0;
    return { ok: true };
  }],
  ['POST', '/neighbour/conversations/:id/typing', (r, p) => {
    nbMe(r);
    nbChat(p.id);
    return { ok: true };
  }],
  ['PUT', '/neighbour/conversations/:id/archive', (r, p) => {
    nbMe(r);
    nbChat(p.id).archived = Boolean(r.body.archived);
    return { archived: Boolean(r.body.archived) };
  }],
  ['GET', '/neighbour/blocks', (r) => {
    nbMe(r);
    return { blocked: nb().blocks.filter((b) => b.by === 'me').map((b) => ({ ...nbPublic(nbPerson(b.who)), online: false, blocked_at: b.at })) };
  }],
  ['POST', '/neighbour/blocks', (r) => {
    nbMe(r);
    const person = nb().people.find((x) => x.handle === r.body.handle) || fail(404, 'We couldn\'t find this person.');
    if (!nbBlocked(person.key)) nb().blocks.push({ by: 'me', who: person.key, at: nowIso() });
    return { blocked: true };
  }],
  ['DELETE', '/neighbour/blocks/:handle', (r, p) => {
    nbMe(r);
    const person = nb().people.find((x) => x.handle === p.handle);
    if (person) nb().blocks = nb().blocks.filter((b) => !(b.by === 'me' && b.who === person.key));
    return { blocked: false };
  }],
  // Groups (demo).
  ['POST', '/neighbour/groups', (r) => {
    nbMe(r);
    const name = String(r.body.name || '').trim();
    if (name.length < 2 || name.length > 60) fail(400, 'A group name is 2 to 60 characters.');
    const members = (r.body.handles || []).map((h) => nb().people.find((p) => p.handle === h)?.key).filter(Boolean);
    const group = { id: nextId('nbg'), name, admins: ['me'], members: ['me', ...members], unread: 0, archived: false, messages: [
      { id: nextId('nbm'), from: 'system', body: `You created the group "${name}".`, created_at: nowIso() },
    ] };
    nb().groups.push(group);
    return neighbourConversation(group, {});
  }],
  ['PUT', '/neighbour/groups/:id', (r, p) => {
    nbMe(r);
    const group = nbChat(p.id);
    if (r.body.name !== undefined) {
      const name = String(r.body.name).trim();
      if (name.length < 2 || name.length > 60) fail(400, 'A group name is 2 to 60 characters.');
      group.name = name;
      group.messages.push({ id: nextId('nbm'), from: 'system', body: `You renamed the group to "${name}".`, created_at: nowIso() });
    }
    return neighbourConversation(group, {});
  }],
  ['POST', '/neighbour/groups/:id/members', (r, p) => {
    nbMe(r);
    const group = nbChat(p.id);
    const added = (r.body.handles || []).map((h) => nb().people.find((x) => x.handle === h)).filter((x) => x && !group.members.includes(x.key));
    if (!added.length) fail(400, 'Choose someone who is not in the group yet.');
    added.forEach((x) => group.members.push(x.key));
    group.messages.push({ id: nextId('nbm'), from: 'system', body: `You added ${added.map((x) => x.display_name).join(', ')}.`, created_at: nowIso() });
    return neighbourConversation(group, {});
  }],
  ['DELETE', '/neighbour/groups/:id/members/:handle', (r, p) => {
    nbMe(r);
    const group = nbChat(p.id);
    const person = nb().people.find((x) => x.handle === p.handle) || fail(404, 'This person is not in the group.');
    group.members = group.members.filter((k) => k !== person.key);
    group.admins = group.admins.filter((k) => k !== person.key);
    group.messages.push({ id: nextId('nbm'), from: 'system', body: `You removed ${person.display_name}.`, created_at: nowIso() });
    return neighbourConversation(group, {});
  }],
  ['PUT', '/neighbour/groups/:id/admins/:handle', (r, p) => {
    nbMe(r);
    const group = nbChat(p.id);
    const person = nb().people.find((x) => x.handle === p.handle) || fail(404, 'This person is not in the group.');
    group.admins = r.body.admin ? [...new Set([...group.admins, person.key])] : group.admins.filter((k) => k !== person.key);
    return neighbourConversation(group, {});
  }],
  ['POST', '/neighbour/groups/:id/leave', (r, p) => {
    nbMe(r);
    nb().groups = nb().groups.filter((g) => g.id !== p.id);
    return { left: true };
  }],
  // Posts (demo).
  ['GET', '/neighbour/posts', (r) => {
    nbMe(r);
    const q = String(r.query.q || '').trim().toLowerCase();
    const mine = String(r.query.mine || '') === '1';
    const list = nb().posts.filter((x) => !x.deleted && (!mine || x.author === 'me') && (!q || `${x.service} ${x.body}`.toLowerCase().includes(q)));
    const posts = list.map((x) => ({
      id: x.id, body: x.body, service: x.service || '', media: x.media || null,
      author: x.author === 'me' ? { ...nbPublic(nbMe(r)), online: true } : nbPublic(nbPerson(x.author)), mine: x.author === 'me', created_at: x.created_at,
      comment_count: nb().comments.filter((c) => c.post === x.id && !c.deleted).length,
      edited_at: x.edited_at || null,
    }));
    return { posts, meta: { page: 1, limit: 20, total: posts.length } };
  }],
  ['POST', '/neighbour/posts', (r) => {
    const author = nbMe(r);
    const isForm = typeof FormData !== 'undefined' && r.body instanceof FormData;
    const body = String((isForm ? r.body.get('body') : r.body.body) || '').trim();
    const service = String((isForm ? r.body.get('service') : r.body.service) || '').trim();
    const file = isForm ? r.body.get('media') : null;
    if (body.length < 3) fail(400, 'Say what you need (at least 3 characters).');
    const post = { id: nextId('nbp'), author: 'me', body, service, created_at: nowIso(), media: file && file.size ? { kind: nbFileKind(file), type: file.type, size: file.size, url: '/neighbour/posts/demo/media' } : null };
    nb().posts.unshift(post);
    return { post: { ...post, author: nbPublic(author), mine: true, comment_count: 0 } };
  }],
  ['PUT', '/neighbour/posts/:id', (r, p) => {
    const author = nbMe(r);
    const post = nb().posts.find((x) => x.id === p.id && x.author === 'me' && !x.deleted) || fail(404, 'Post not found.', 'POST_NOT_FOUND');
    const body = r.body.body === undefined ? post.body : String(r.body.body).trim();
    const service = r.body.service === undefined ? post.service || '' : String(r.body.service).trim();
    if (body.length < 3) fail(400, 'Say what you need (at least 3 characters).');
    if (service.length > 40) fail(400, 'The service can be at most 40 characters.');
    if (body !== post.body || service !== (post.service || '')) Object.assign(post, { body, service, edited_at: nowIso() });
    return { post: { ...post, author: nbPublic(author), mine: true, edited_at: post.edited_at || null, comment_count: nb().comments.filter((c) => c.post === post.id && !c.deleted).length } };
  }],
  ['DELETE', '/neighbour/posts/:id', (r, p) => {
    nbMe(r);
    const post = nb().posts.find((x) => x.id === p.id && x.author === 'me') || fail(404, 'Post not found.', 'POST_NOT_FOUND');
    post.deleted = true;
    return { deleted: true };
  }],
  // Post comments (demo): anyone comments, anyone replies (one level).
  ['GET', '/neighbour/posts/:id/comments', (r, p) => {
    const me = nbMe(r);
    const post = nb().posts.find((x) => x.id === p.id && !x.deleted) || fail(404, 'Post not found.', 'POST_NOT_FOUND');
    const live = nb().comments.filter((c) => c.post === post.id && !c.deleted);
    const show = (c) => ({
      id: c.id, parent_id: c.parent, body: c.body, created_at: c.created_at,
      author: c.author === 'me' ? { ...nbPublic(me), online: true } : nbPublic(nbPerson(c.author)),
      mine: c.author === 'me', by_post_author: c.author === post.author, can_delete: c.author === 'me' || post.author === 'me',
    });
    const top = live.filter((c) => !c.parent);
    return {
      comments: top.map((c) => { const replies = live.filter((x) => x.parent === c.id); return { ...show(c), reply_count: replies.length, replies: replies.map(show) }; }),
      comment_count: live.length,
      meta: { page: 1, limit: 20, total: top.length },
    };
  }],
  ['POST', '/neighbour/posts/:id/comments', (r, p) => {
    const me = nbMe(r);
    const post = nb().posts.find((x) => x.id === p.id && !x.deleted) || fail(404, 'Post not found.', 'POST_NOT_FOUND');
    const body = String(r.body.body || '').trim();
    if (!body) fail(400, 'Write a comment first.');
    if (body.length > 500) fail(400, 'Comments can be at most 500 characters.');
    let parent = null;
    if (r.body.parent_id) {
      const answered = nb().comments.find((c) => c.id === r.body.parent_id && c.post === post.id && !c.deleted) || fail(404, 'This comment is no longer there.', 'COMMENT_NOT_FOUND');
      parent = answered.parent || answered.id;
    }
    const comment = { id: nextId('nbcm'), post: post.id, author: 'me', parent, body, created_at: nowIso() };
    nb().comments.push(comment);
    return { comment: { id: comment.id, parent_id: parent, body, created_at: comment.created_at, author: { ...nbPublic(me), online: true }, mine: true, by_post_author: post.author === 'me', can_delete: true, ...(parent ? {} : { reply_count: 0, replies: [] }) } };
  }],
  ['DELETE', '/neighbour/posts/:id/comments/:commentId', (r, p) => {
    nbMe(r);
    const post = nb().posts.find((x) => x.id === p.id && !x.deleted);
    const comment = post && nb().comments.find((c) => c.id === p.commentId && c.post === post.id && !c.deleted);
    if (!comment || (comment.author !== 'me' && post.author !== 'me')) fail(404, 'Comment not found.', 'COMMENT_NOT_FOUND');
    for (const c of nb().comments) if (c.id === comment.id || c.parent === comment.id) c.deleted = true;
    return { deleted: true };
  }],
  ['POST', '/neighbour/reports', (r) => {
    const reporter = nbMe(r);
    const person = nb().people.find((x) => x.handle === r.body.handle) || fail(404, 'We couldn\'t find this person.');
    if (!['spam', 'harassment', 'scam', 'inappropriate', 'other'].includes(r.body.reason)) fail(400, 'Choose why you are reporting.');
    const chat = r.body.conversation_id ? nbChat(r.body.conversation_id) : null;
    const message = chat && r.body.message_id ? chat.messages.find((m) => m.id === r.body.message_id && m.from === person.key) : null;
    const report = {
      id: nextId('nbr'), reason: r.body.reason, details: String(r.body.details || ''), reporter_name: reporter.display_name,
      reported_name: person.display_name, reported_username: person.username, reports_against_person: 1,
      message: message ? { kind: 'text', body: message.body, attachment_name: '', created_at: message.created_at } : null,
      status: 'open', action: null, restricted_until: null, admin_note: '', resolved_at: null, created_at: nowIso(), reported_restricted_until: null,
    };
    nb().reports.unshift(report);
    if (r.body.block === true && !nbBlocked(person.key)) nb().blocks.push({ by: 'me', who: person.key, at: nowIso() });
    return { report: { id: report.id, status: 'open' } };
  }],
  ['GET', '/admin/neighbour/reports', (r) => {
    admin(r);
    const items = nb().reports.filter((x) => !r.query.status || x.status === r.query.status);
    return { items, meta: { page: 1, limit: 20, total: items.length } };
  }],
  ['POST', '/admin/neighbour/reports/:id/resolve', (r, p) => {
    admin(r);
    const report = nb().reports.find((x) => x.id === p.id) || fail(404, 'Report not found.');
    if (report.status !== 'open') fail(409, 'This report was already handled.', 'REPORT_CLOSED');
    const action = r.body.action;
    if (!['dismiss', 'warn', 'restrict'].includes(action)) fail(400, 'Choose what to do.');
    report.status = action === 'dismiss' ? 'dismissed' : 'actioned';
    report.action = action === 'dismiss' ? 'none' : action === 'warn' ? 'warned' : 'restricted';
    if (action === 'restrict') report.restricted_until = report.reported_restricted_until = new Date(Date.now() + (Number(r.body.days) || 7) * 86400000).toISOString();
    report.admin_note = String(r.body.note || '');
    report.resolved_at = nowIso();
    return { report: { id: report.id, status: report.status, action: report.action, restricted_until: report.restricted_until } };
  }],
  ['POST', '/admin/neighbour/reports/:id/lift-restriction', (r, p) => {
    admin(r);
    const report = nb().reports.find((x) => x.id === p.id) || fail(404, 'Report not found.');
    report.reported_restricted_until = null;
    return { lifted: true };
  }],
];
function neighbourConversation(chat, query = {}) {
  chat.unread = 0;
  if (chat.members) {
    const after = query.after ? new Date(query.after) : null;
    return {
      conversation: {
        ...nbGroupItem(chat), typing: false, typing_names: [], blocked_by_me: false, can_send: true, cannot_send_reason: null,
        members: chat.members.map((key) => (key === 'me'
          ? { handle: null, display_name: 'You', username: null, online: true, available: true, services: [], admin: chat.admins.includes('me'), me: true }
          : { ...nbPublic(nbPerson(key)), admin: chat.admins.includes(key), me: false })),
      },
      messages: chat.messages.filter((m) => !after || new Date(m.created_at) > after).map((m) => nbMessage(chat, m)),
      has_more_before: false,
    };
  }
  const other = nbPerson(chat.b);
  const blocked = nbBlocked(chat.b);
  const after = query.after ? new Date(query.after) : null;
  const messages = chat.messages.filter((m) => !after || new Date(m.created_at) > after);
  return {
    conversation: { ...nbItem(chat), typing: false, blocked_by_me: blocked, can_send: !blocked, cannot_send_reason: blocked ? 'You blocked this person.' : null },
    messages: messages.map((m) => nbMessage(chat, m)),
    has_more_before: false,
  };
}

/* ---------------------------- trusted devices ---------------------------- */

// The demo's stand-in for the HttpOnly session cookie: which roles this
// browser is signed in to, kept with the demo data (see handle()).
const SESSION_BASES = { customer: '/auth', vendor: '/vendor/auth', driver: '/driver/auth', admin: '/admin/auth' };
const ROLE_OF_TOKEN = Object.fromEntries(Object.entries(TOKENS).map(([role, token]) => [token, role]));
const trusted = () => {
  sessions.trusted = sessions.trusted || {};
  return sessions.trusted;
};
const demoDevices = (role) => [
  { id: `demo-${role}-this`, device: 'This browser', client: 'web', verified_with: role === 'admin' ? 'password' : 'otp', created_at: trusted()[role] || nowIso(), last_used_at: nowIso(), expires_at: new Date(Date.now() + (role === 'admin' ? 12 * 3600e3 : 30 * 86400e3)).toISOString(), current: true },
  ...(sessions.trustedOther?.[role] === false ? [] : [{ id: `demo-${role}-phone`, device: 'KitchenLink app', client: 'app', verified_with: 'otp', created_at: '2026-01-05T08:00:00.000Z', last_used_at: '2026-01-06T18:30:00.000Z', expires_at: '2026-02-04T08:00:00.000Z', current: false }]),
];
const trustedDeviceRoutes = Object.entries(SESSION_BASES).flatMap(([role, base]) => {
  const renewal = () => ({ token: TOKENS[role], token_type: 'Bearer', expires_in: '15m', session: demoDevices(role)[0] });
  const removeOther = () => {
    sessions.trustedOther = { ...(sessions.trustedOther || {}), [role]: false };
  };
  return [
    ['POST', `${base}/session/refresh`, () => (trusted()[role] ? renewal() : fail(401, 'You are not signed in on this device.', 'SESSION_MISSING'))],
    ['POST', `${base}/session/logout`, () => {
      delete trusted()[role];
      return { signed_out: true };
    }],
    ['POST', `${base}/session/upgrade`, (r) => {
      signedIn(r, role);
      trusted()[role] = nowIso();
      return renewal();
    }],
    ['GET', `${base}/sessions`, (r) => {
      signedIn(r, role);
      return { sessions: demoDevices(role) };
    }],
    ['DELETE', `${base}/sessions/:id`, (r, p) => {
      signedIn(r, role);
      if (p.id === `demo-${role}-this`) {
        delete trusted()[role];
        return { revoked: true, current: true };
      }
      if (!demoDevices(role).some((device) => device.id === p.id)) fail(404, 'That device was not found.', 'SESSION_NOT_FOUND');
      removeOther();
      return { revoked: true, current: false };
    }],
    ['POST', `${base}/sessions/revoke-others`, (r) => {
      signedIn(r, role);
      const count = demoDevices(role).length - 1;
      removeOther();
      return { revoked: count };
    }],
  ];
});

const ROUTES = [
  ...trustedDeviceRoutes,
  ...kitchenOpsRoutes({
    getState: () => state,
    me,
    fail,
    nextId,
    nowIso,
    findVendor,
    publicVendorDetail,
    // The demo signs employees in to their kitchen's account (the demo has one kitchen session).
    signInStaff: (vendorId, staff) => {
      sessions.vendor = vendorId;
      return { token: TOKENS.vendor, vendor: vendorAccount(findVendor(vendorId)), staff: { id: staff.id, name: staff.name, username: staff.username } };
    },
  }),
  // Big-event delivery: coverage, platform pricing and special delivery negotiations.
  ...bigEventDeliveryRoutes({ getState: () => state, me, fail, nowIso, findVendor, findCustomer, admin, eventOffer, notify }),
  // Optional kitchen modules: store, programmes, report previews, module settings.
  ...moduleRoutes({ getState: () => state, me, fail, nextId, nowIso, findVendor }),
  // One phone number, many accounts (/identity/*) and the host programme.
  ...identityAndHostRoutes({
    getState: () => state,
    getSessions: () => sessions,
    TOKENS,
    bearer,
    fail,
    nextId,
    nowIso,
    findVendor,
    findCustomer,
    findDriver,
    vendorAccount,
    driverAccount,
    admin,
    me,
    serviceOf: serviceOfType,
    vendorTypeLabel,
    // The same sign-up as /vendor/auth/register, minus its one-phone check.
    registerVendor: (values) => {
      const handler = vendorRoutes.find(([method, path]) => method === 'POST' && path === '/vendor/auth/register')[2];
      const phone = values.phone;
      const clash = state.vendors.filter((v) => v.phone === phone);
      clash.forEach((v) => { v.phone = `${phone}#`; });
      try {
        return handler({ body: values });
      } finally {
        clash.forEach((v) => { v.phone = phone; });
      }
    },
  }),
  ...customerRoutes,
  ...extraCustomerRoutes,
  ...vendorRoutes,
  ...extraVendorRoutes,
  ...driverRoutes,
  ...extraDriverRoutes,
  ...adminRoutes,
  ...extraAdminRoutes,
  ...neighbourRoutes,
  ...nearbyRoutes,
].map(([method, pattern, handler]) => {
  const keys = [];
  const regex = new RegExp(
    `^${pattern.replace(/:(\w+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    })}$`,
  );
  // Fixed paths win over parameter paths (/orders/refunds before /orders/:id).
  return { method, regex, keys, handler, specificity: keys.length };
}).sort((a, b) => a.specificity - b.specificity);

/** Admin changes show on the audit page ("vendors.status" for PATCH /admin/vendors/v8/status). */
function logAdminAction(method, path) {
  if (!path.startsWith('/admin/') || path.startsWith('/admin/auth/') || path.includes('/notifications')) return;
  const parts = path.slice('/admin/'.length).split('/');
  const target = parts[1] && !['counts', 'reorder', 'invitations'].includes(parts[1]) ? parts[1] : '';
  const rest = parts.slice(target ? 2 : 1);
  const action = [parts[0], ...(rest.length ? rest : method === 'POST' ? ['create'] : [])].join('.');
  const who = adminProfile();
  state.audit.unshift({
    id: nextId('log'),
    action: method === 'DELETE' ? `${action}.delete` : action,
    admin_name: who.name,
    admin_email: who.email,
    target_type: parts[0].replace(/s$/, ''),
    target_label: target,
    ip: '127.0.0.1',
    created_at: nowIso(),
  });
}

/**
 * Answers one API request.
 * @param {{method:string, path:string, query:URLSearchParams, headers:Object, body:any}} request
 * @returns {{status:number, body:any}}
 */
export function handle(request) {
  load();
  tick();
  const method = request.method.toUpperCase();
  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const match = request.path.match(route.regex);
    if (!match) continue;
    const params = Object.fromEntries(route.keys.map((key, i) => [key, decodeURIComponent(match[i + 1])]));
    try {
      const body = route.handler({ ...request, body: request.body ?? {} }, params);
      // A sign-in trusts this browser for that role; signing out ends it.
      const issuedRole = ROLE_OF_TOKEN[body?.token];
      if (issuedRole && !/\/session\/refresh$/.test(request.path)) {
        trusted()[issuedRole] = nowIso();
        sessions.trustedOther = { ...(sessions.trustedOther || {}), [issuedRole]: true };
      }
      const signedOutRole = Object.keys(SESSION_BASES).find((role) => [`${SESSION_BASES[role]}/logout`, `${SESSION_BASES[role]}/logout-all`].includes(request.path));
      if (signedOutRole) delete trusted()[signedOutRole];
      if (method !== 'GET') {
        logAdminAction(method, request.path);
        save();
      }
      return { status: 200, body };
    } catch (error) {
      if (!(error instanceof HttpError)) {
        // eslint-disable-next-line no-console
        console.error('[demo api]', method, request.path, error);
        return { status: 500, body: { error: { message: 'The demo backend hit an error. Try resetting the demo data.' } } };
      }
      return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } } };
    }
  }
  return {
    status: 501,
    body: { error: { code: 'DEMO_NOT_AVAILABLE', message: 'This part of KitchenLink has no demo data yet. Connect a backend to use it.' } },
  };
}


/* Hero adverts (demo copy of the backend's defaults). */
const HERO_SERVICES = ['food', 'grocery', 'taxi', 'marketplace'];
const heroSlide = (service, n, title, text, image_url, link) => ({ id: `default-${service}-${n}`, service, title, text, image_url, link, is_default: true });
const HERO_DEFAULTS = {
  food: [
    heroSlide('food', 1, 'Fresh from kitchens near you', 'Cooked to order and brought to your door.', '/images/home/hero-chef.jpg', '/vendors'),
    heroSlide('food', 2, 'Pizza, burgers and more', 'Your favourites from restaurants around you.', '/images/home/promo-pizza.jpg', '/vendors'),
    heroSlide('food', 3, 'Kitchens on the map', 'See every open kitchen near you.', '/images/home/food/spread.jpg', '/vendors?view=map'),
  ],
  grocery: [
    heroSlide('grocery', 1, 'Fresh every day', 'Fruit, vegetables and everyday groceries from shops near you.', '/images/home/hero-groceries.jpg', '/groceries'),
    heroSlide('grocery', 2, 'Healthy and fresh', 'Salad, fruit and greens, delivered or picked up.', '/images/home/food/salad.jpg', '/groceries'),
    heroSlide('grocery', 3, 'Bread and breakfast', 'Bread, milk and the basics for your morning.', '/images/home/food/bread.jpg', '/groceries'),
  ],
  taxi: [
    heroSlide('taxi', 1, 'Share a ride', 'Take a free seat with a driver going your way.', '/images/home/hero-taxi.jpg', '/taxi?service=ride'),
    heroSlide('taxi', 2, 'A taxi just for you', 'Pick a driver near you and pay in the app.', '/images/home/hero-taxi.jpg', '/taxi?service=taxi'),
    heroSlide('taxi', 3, 'Moving house?', 'A rifani, a pickup or a truck, priced by distance.', '/images/home/hero-taxi.jpg', '/taxi?service=move'),
  ],
  marketplace: [
    heroSlide('marketplace', 1, 'Coffee and more', 'Coffee, tea and drinks from shops and kitchen stores.', '/images/home/food/coffee.jpg', '/marketplace'),
    heroSlide('marketplace', 2, 'Cakes and sweets', 'Cakes and desserts to order.', '/images/home/food/cake.jpg', '/marketplace'),
    heroSlide('marketplace', 3, 'Juices and fresh drinks', 'Pressed juices from the stores near you.', '/images/home/food/juice.jpg', '/marketplace'),
  ],
};
function heroAdverts() {
  if (!Array.isArray(state.heroAdverts)) state.heroAdverts = [];
  return state.heroAdverts;
}
function heroTerms() {
  return { price_per_week_rwf: 3000, max_weeks: 12, interval_seconds: 5, services: HERO_SERVICES };
}
function heroStatus(a) {
  if (a.review_status === 'rejected') return 'rejected';
  if (a.review_status === 'pending') return 'pending_review';
  if (a.payment_status === 'paid') return a.ends_at && Date.parse(a.ends_at) <= Date.now() ? 'ended' : a.is_active ? 'running' : 'paused';
  return 'awaiting_payment';
}
function heroAdminView(a) {
  return a.source === 'customer' ? { ...a, status: heroStatus(a) } : { ...a, source: 'admin' };
}
function heroMine(a) {
  const status = heroStatus(a);
  return { ...heroAdminView(a), can_pay: status === 'awaiting_payment', can_withdraw: ['pending_review', 'awaiting_payment'].includes(status) };
}
function heroService(value) {
  const service = String(value || '').toLowerCase();
  if (!HERO_SERVICES.includes(service)) fail(400, 'Choose a service: food, grocery, taxi or marketplace.');
  return service;
}
function heroLink(value) {
  const link = String(value || '').trim();
  if (!link) return '';
  if ((link.startsWith('/') && !link.startsWith('//')) || /^https:\/\//i.test(link)) return link;
  return fail(400, 'The link must be a page of the site (starting with /) or an https:// address.');
}
/** A JSON body, or the admin form (FormData: the picture becomes a blob: address in the demo). */
function heroBody(body) {
  if (typeof FormData === 'undefined' || !(body instanceof FormData)) return body || {};
  const out = {};
  for (const [key, value] of body.entries()) {
    if (key === 'image' && value && typeof value === 'object') out.image_url = URL.createObjectURL(value);
    else out[key] = value;
  }
  return out;
}
