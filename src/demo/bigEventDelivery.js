/**
 * Demo answers for big-event delivery (backend services/bigEventDeliveryService,
 * vendorCoverageService and specialDeliveryService): the platform's pricing,
 * each kitchen's delivery coverage, and special delivery negotiations between
 * a customer and a kitchen (requests, quotations, chat, disputes). Same shapes
 * and the same status rules as the backend; state lives with the rest of the
 * demo data in the browser.
 */

// Rwanda's districts: [code, name, province, lat, lng] (backend config/rwandaDistricts.js).
const DISTRICT_ROWS = [
  ['gasabo', 'Gasabo', 'Kigali City', -1.885, 30.135], ['kicukiro', 'Kicukiro', 'Kigali City', -2.01, 30.13], ['nyarugenge', 'Nyarugenge', 'Kigali City', -1.96, 30.04],
  ['bugesera', 'Bugesera', 'Eastern', -2.23, 30.16], ['gatsibo', 'Gatsibo', 'Eastern', -1.58, 30.45], ['kayonza', 'Kayonza', 'Eastern', -1.9, 30.62], ['kirehe', 'Kirehe', 'Eastern', -2.26, 30.7],
  ['ngoma', 'Ngoma', 'Eastern', -2.16, 30.47], ['nyagatare', 'Nyagatare', 'Eastern', -1.3, 30.33], ['rwamagana', 'Rwamagana', 'Eastern', -1.95, 30.43],
  ['burera', 'Burera', 'Northern', -1.47, 29.83], ['gakenke', 'Gakenke', 'Northern', -1.69, 29.78], ['gicumbi', 'Gicumbi', 'Northern', -1.63, 30.07], ['musanze', 'Musanze', 'Northern', -1.5, 29.6], ['rulindo', 'Rulindo', 'Northern', -1.73, 30],
  ['gisagara', 'Gisagara', 'Southern', -2.6, 29.83], ['huye', 'Huye', 'Southern', -2.6, 29.74], ['kamonyi', 'Kamonyi', 'Southern', -2, 29.9], ['muhanga', 'Muhanga', 'Southern', -2.08, 29.75],
  ['nyamagabe', 'Nyamagabe', 'Southern', -2.45, 29.45], ['nyanza', 'Nyanza', 'Southern', -2.35, 29.75], ['nyaruguru', 'Nyaruguru', 'Southern', -2.7, 29.5], ['ruhango', 'Ruhango', 'Southern', -2.22, 29.78],
  ['karongi', 'Karongi', 'Western', -2.08, 29.4], ['ngororero', 'Ngororero', 'Western', -1.87, 29.62], ['nyabihu', 'Nyabihu', 'Western', -1.65, 29.5], ['nyamasheke', 'Nyamasheke', 'Western', -2.33, 29.1],
  ['rubavu', 'Rubavu', 'Western', -1.7, 29.33], ['rusizi', 'Rusizi', 'Western', -2.48, 28.95], ['rutsiro', 'Rutsiro', 'Western', -1.93, 29.33],
];
export const DISTRICTS = DISTRICT_ROWS.map(([code, name, province, lat, lng]) => ({ code, name, province, lat, lng }));
const publicDistrict = ({ code, name, province }) => ({ code, name, province });
const districtByCode = (code) => DISTRICTS.find((d) => d.code === code) || null;

const toRad = (deg) => (deg * Math.PI) / 180;
function straightKm(aLat, aLng, bLat, bLng) {
  const h = Math.sin(toRad(bLat - aLat) / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(toRad(bLng - aLng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const districtFor = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) ? DISTRICTS.reduce((best, d) => (straightKm(lat, lng, d.lat, d.lng) < straightKm(lat, lng, best.lat, best.lng) ? d : best)) : null;

/* ------------------------------ rules (backend config) ------------------------------ */

const C = 'customer';
const V = 'vendor';
const S = 'system';
const A = 'admin';
const OPEN_NEGOTIATION = { quotation_submitted: [V], vendor_declined: [V], customer_cancelled: [C] };
const TRANSITIONS = {
  pending_vendor_review: { negotiation_accepted: [V], awaiting_customer_information: [V], vendor_declined: [V], customer_cancelled: [C] },
  awaiting_customer_information: { pending_vendor_review: [C], negotiation_accepted: [V], vendor_declined: [V], customer_cancelled: [C] },
  negotiation_accepted: { negotiating: [C, V, S], ...OPEN_NEGOTIATION },
  negotiating: { ...OPEN_NEGOTIATION },
  quotation_submitted: {
    quotation_submitted: [V], quotation_accepted: [C], quotation_revision_requested: [C], quotation_rejected: [C], quotation_expired: [S], negotiating: [V], vendor_declined: [V], customer_cancelled: [C],
  },
  quotation_revision_requested: { negotiating: [C, V, S], ...OPEN_NEGOTIATION },
  quotation_rejected: { negotiating: [C, V, S], ...OPEN_NEGOTIATION },
  quotation_expired: { negotiating: [C, V, S], ...OPEN_NEGOTIATION },
  quotation_accepted: { delivery_confirmed: [S], customer_cancelled: [C, S], disputed: [C, V] },
  delivery_confirmed: { completed: [S, A], customer_cancelled: [S, A], disputed: [C, V] },
  disputed: { completed: [A], customer_cancelled: [A], delivery_confirmed: [A] },
  vendor_declined: {},
  customer_cancelled: {},
  completed: {},
};
const CLOSED = ['vendor_declined', 'customer_cancelled', 'completed'];
const QUOTABLE = Object.keys(TRANSITIONS).filter((from) => TRANSITIONS[from].quotation_submitted);
const CHAT_OPEN = Object.keys(TRANSITIONS).filter((s) => !['pending_vendor_review', ...CLOSED].includes(s));
const STATUS_LABELS = {
  pending_vendor_review: 'Waiting for the kitchen', negotiation_accepted: 'Kitchen is open to discuss', awaiting_customer_information: 'Kitchen needs more information',
  negotiating: 'Discussing the delivery', quotation_submitted: 'Quotation received', quotation_revision_requested: 'New price requested', quotation_accepted: 'Price agreed',
  quotation_rejected: 'Quotation rejected', vendor_declined: 'Declined by the kitchen', customer_cancelled: 'Cancelled', quotation_expired: 'Quotation expired',
  delivery_confirmed: 'Delivery confirmed', completed: 'Completed', disputed: 'In dispute',
};
const QUOTATION_TRANSITIONS = { submitted: { accepted: [C], rejected: [C], withdrawn: [V, S], superseded: [V], expired: [S] } };
export const ARRANGEMENTS = [
  { code: 'own_vehicle', label: 'Kitchen-owned vehicle' },
  { code: 'rented_vehicle', label: 'Rented vehicle' },
  { code: 'third_party', label: 'Third-party transport' },
  { code: 'multiple_trips', label: 'Multiple vehicles or trips' },
  { code: 'other', label: 'Other arrangement' },
];
const TRIGGER_MESSAGES = {
  outside_coverage: "This destination is outside the kitchen's delivery coverage.",
  above_ceiling: 'The delivery fee for this distance is above the automatic pricing limit.',
  route_unavailable: "We couldn't measure the road distance to this destination.",
  automatic_pricing_off: 'Automatic big-event delivery pricing is switched off, so the kitchen quotes the delivery.',
};
const CUSTOMER_MESSAGE =
  'This delivery destination requires a special delivery arrangement. You can request special delivery and discuss the delivery fee with the vendor before confirming your order.';
const PRIVACY_NOTE = 'Chats are kept so our support team can help if there is a problem. Never share passwords or payment codes.';
const DEFAULT_SETTINGS = { enabled: true, starting_fee_rwf: 3000, per_meter_rwf: 0.5, min_fee_rwf: 3000, auto_ceiling_rwf: 40000, quotation_validity_hours: 48 };
const COVERAGE_LIMITS = { areas: 40, radius_km: [1, 300] };
const HOUR = 3600_000;
const MIN_LEAD_HOURS = 48;
const rwf = (n) => `${Number(n).toLocaleString('en-US')} RWF`;

/* ------------------------------------ state ------------------------------------ */

/** The demo's big-event delivery data, created on first use (two kitchens deliver, one request is open). */
export function bigEventData(state) {
  if (state.bigEvent) return state.bigEvent;
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const data = {
    settings: { ...DEFAULT_SETTINGS },
    saved_at: null,
    seq: 1,
    coverage: {
      v1: { big_event_enabled: true, areas: [
        { id: 'area0001', kind: 'radius', district: null, label: 'Within 15 km of my kitchen', latitude: null, longitude: null, radius_km: 15 },
        { id: 'area0002', kind: 'district', district: 'gasabo', label: 'Gasabo', latitude: null, longitude: null, radius_km: null },
      ], updated_at: null },
      v3: { big_event_enabled: true, areas: [{ id: 'area0003', kind: 'district', district: 'nyarugenge', label: 'Nyarugenge', latitude: null, longitude: null, radius_km: null }], updated_at: null },
    },
    requests: [],
    quotations: [],
  };
  // A wedding in Musanze: outside the kitchen's coverage, the kitchen has sent a price.
  const eventAt = now + 12 * 24 * HOUR;
  const request = {
    id: 'sd-1', reference: 'SD-000001', customer_id: 'cus-1', vendor_id: 'v1', status: 'quotation_submitted', is_active: true,
    event: { package_id: '', package_name: '', guests: 150, event_at: iso(eventAt), description: 'Wedding reception' },
    delivery_location: { address: 'Musanze, near the stadium', latitude: -1.4995, longitude: 29.6347, note: '', neighborhood: '' },
    destination_district: 'musanze',
    pickup: null, route: { distance_m: 112000, distance_source: 'demo', duration_minutes: 150 },
    trigger_reasons: ['outside_coverage', 'above_ceiling'], calculated_fee_rwf: 59000, auto_ceiling_rwf: 40000,
    requested_delivery_at: iso(eventAt - 2 * HOUR), instructions: 'Please arrive two hours early to set up.',
    info_request: '', decline_reason: '', cancel_reason: '', dispute: null, agreed_fee_rwf: null, agreed_at: null, accepted_quotation_id: null,
    active_quotation_id: 'sdq-1', order_id: null, quotations_count: 1, unread_by_customer: 1, unread_by_vendor: 0, customer_read_at: null, vendor_read_at: iso(now - 3 * HOUR),
    status_history: [
      { from: null, to: 'pending_vendor_review', actor_role: 'customer', reason: 'outside_coverage, above_ceiling', at: iso(now - 26 * HOUR) },
      { from: 'pending_vendor_review', to: 'negotiation_accepted', actor_role: 'vendor', reason: 'Kitchen accepted to negotiate', at: iso(now - 24 * HOUR) },
      { from: 'negotiation_accepted', to: 'negotiating', actor_role: 'system', reason: 'First message', at: iso(now - 23 * HOUR) },
      { from: 'negotiating', to: 'quotation_submitted', actor_role: 'vendor', reason: 'Submitted SD-000001-Q1: 55,000 RWF', at: iso(now - 3 * HOUR) },
    ],
    messages: [
      { id: 'sdm-1', kind: 'system', author_role: 'system', body: 'Inzu Heritage Kitchen is open to arranging this delivery. Discuss the details here; the price is only agreed through a formal quotation.', created_at: iso(now - 24 * HOUR) },
      { id: 'sdm-2', kind: 'text', author_role: 'customer', body: 'The venue has a loading area behind the hall.', created_at: iso(now - 23 * HOUR) },
      { id: 'sdm-3', kind: 'quotation', author_role: 'vendor', body: 'Quotation SD-000001-Q1: 55,000 RWF for delivery.', quotation_id: 'sdq-1', created_at: iso(now - 3 * HOUR) },
    ],
    created_at: iso(now - 26 * HOUR),
    updated_at: iso(now - 3 * HOUR),
  };
  data.requests.push(request);
  data.quotations.push({
    id: 'sdq-1', request_id: 'sd-1', reference: 'SD-000001-Q1', version: 1, status: 'submitted', fee_rwf: 55000,
    destination: { address: request.delivery_location.address, latitude: request.delivery_location.latitude, longitude: request.delivery_location.longitude },
    proposed_delivery_at: request.requested_delivery_at, arrangements: ['rented_vehicle'], arrangement_description: 'A rented van with two staff; we leave Kigali at 8:00.',
    conditions: 'Fuel included.', valid_until: iso(now + 45 * HOUR), submitted_at: iso(now - 3 * HOUR), decided_at: null, decision_note: '',
    status_history: [{ from: 'draft', to: 'submitted', actor_role: 'vendor', at: iso(now - 3 * HOUR) }],
  });
  state.bigEvent = data;
  return data;
}

function coverageOf(state, vendorId) {
  const own = bigEventData(state).coverage[vendorId] || { big_event_enabled: false, areas: [], updated_at: null };
  return {
    big_event_enabled: Boolean(own.big_event_enabled),
    areas: own.areas.map((a) => ({ ...a, district_name: a.district ? districtByCode(a.district)?.name ?? a.district : null })),
    updated_at: own.updated_at,
  };
}

function checkCoverage(state, vendor, lat, lng) {
  const coverage = coverageOf(state, vendor.id);
  const district = districtFor(lat, lng);
  const matched = coverage.areas.find((a) =>
    a.kind === 'district'
      ? district && a.district === district.code
      : straightKm(a.latitude ?? vendor.latitude, a.longitude ?? vendor.longitude, lat, lng) <= a.radius_km);
  return {
    big_event_enabled: coverage.big_event_enabled,
    covered: coverage.big_event_enabled && Boolean(matched),
    district: district ? publicDistrict(district) : null,
    matched_area: matched ? { id: matched.id, kind: matched.kind, label: matched.label } : null,
  };
}

/**
 * The platform's big-event delivery price to a point (backend priceFor):
 * 'automatic', 'negotiation_required' or 'unavailable'. Roads are taken as
 * 1.3 × the straight line.
 */
export function priceBigEventDelivery(state, vendor, point) {
  const settings = bigEventData(state).settings;
  const coverage = coverageOf(state, vendor.id);
  const base = { ceiling_rwf: settings.auto_ceiling_rwf, starting_fee_rwf: settings.starting_fee_rwf, per_meter_rwf: settings.per_meter_rwf };
  if (!coverage.big_event_enabled) {
    return {
      ...base, status: 'unavailable', reasons: ['kitchen_does_not_deliver'], fee_rwf: null, calculated_fee_rwf: null, can_request_special_delivery: false,
      message: "This kitchen doesn't deliver big-event orders. You can pick the food up at the kitchen.",
    };
  }
  const inCoverage = checkCoverage(state, vendor, point.latitude, point.longitude);
  const meters = Math.round(straightKm(vendor.latitude, vendor.longitude, point.latitude, point.longitude) * 1.3 * 1000);
  const formula = Math.round(settings.starting_fee_rwf + meters * settings.per_meter_rwf);
  const fee = Math.max(settings.min_fee_rwf, formula);
  const reasons = [];
  if (!inCoverage.covered) reasons.push('outside_coverage');
  if (!settings.enabled) reasons.push('automatic_pricing_off');
  else if (fee > settings.auto_ceiling_rwf) reasons.push('above_ceiling');
  const automatic = reasons.length === 0;
  return {
    ...base,
    status: automatic ? 'automatic' : 'negotiation_required',
    reasons,
    reason_messages: reasons.map((r) => TRIGGER_MESSAGES[r]).filter(Boolean),
    message: automatic ? null : CUSTOMER_MESSAGE,
    can_request_special_delivery: !automatic,
    fee_rwf: automatic ? fee : null,
    calculated_fee_rwf: fee,
    formula_fee_rwf: formula,
    min_fee_rwf: settings.min_fee_rwf,
    distance_m: meters,
    distance_km: Math.round(meters / 100) / 10,
    distance_source: 'demo',
    duration_minutes: Math.round(meters / 1000 / 0.6),
    in_coverage: inCoverage.covered,
    destination_district: inCoverage.district,
    matched_area: inCoverage.matched_area,
  };
}

/** Delivery for a quote before the venue is pinned (backend: 'pending_location'). */
export const pendingDelivery = (state, vendor) => ({ status: coverageOf(state, vendor.id).big_event_enabled ? 'pending_location' : 'unavailable', fee_rwf: null });

/**
 * Event checkout with an agreed special delivery: the request must be the
 * customer's, for this kitchen, price agreed and not used yet. Returns it.
 */
export function agreementFor(state, customerId, requestId, vendorId, fail) {
  const request = bigEventData(state).requests.find((r) => r.id === requestId && r.customer_id === customerId);
  if (!request || request.vendor_id !== vendorId) fail(404, 'Special delivery request not found.', 'SPECIAL_DELIVERY_NOT_FOUND');
  if (request.status !== 'quotation_accepted' || request.order_id) {
    fail(409, 'This delivery agreement can no longer be used for booking.', 'AGREEMENT_NOT_USABLE');
  }
  return request;
}

/** The order was placed and its deposit paid: the agreement is used (backend onOrderPaid). */
export function useAgreement(state, request, orderId) {
  request.order_id = orderId;
  move(request, 'delivery_confirmed', { role: 'system' }, 'The event order was paid');
  note(request, 'The event was booked and paid. The delivery is confirmed.');
}

/* ------------------------------------ helpers ------------------------------------ */

function move(request, to, actor, reason = '', failFn = null) {
  const from = request.status;
  if (!TRANSITIONS[from]?.[to]?.includes(actor.role)) {
    if (failFn) failFn(409, `This special delivery is "${STATUS_LABELS[from] || from}", so it can't be moved to "${STATUS_LABELS[to] || to}".`, 'INVALID_TRANSITION');
    return false;
  }
  request.status = to;
  if (CLOSED.includes(to)) request.is_active = false;
  request.status_history.push({ from, to, actor_role: actor.role, reason, at: new Date().toISOString() });
  request.updated_at = new Date().toISOString();
  return true;
}

function note(request, body) {
  request.messages.push({ id: `sdm-${Date.now()}-${request.messages.length}`, kind: 'system', author_role: 'system', body: body.slice(0, 1000), created_at: new Date().toISOString() });
}

/* ------------------------------------ routes ------------------------------------ */

export function bigEventDeliveryRoutes({ getState, me, fail, nowIso, findVendor, findCustomer, admin, eventOffer, notify }) {
  const data = () => bigEventData(getState());
  const text = (raw, field, { max = 1000, required = false, label = field } = {}) => {
    if (raw != null && typeof raw !== 'string') fail(400, `${label} must be text.`, 'VALIDATION_ERROR');
    const value = (raw || '').trim();
    if (required && !value) fail(400, `${label} is required.`, 'VALIDATION_ERROR');
    if (value.length > max) fail(400, `${label} can be at most ${max} characters.`, 'VALIDATION_ERROR');
    return value;
  };
  const futureDate = (raw, label) => {
    const date = new Date(raw);
    if (raw == null || raw === '' || Number.isNaN(date.getTime())) fail(400, `${label} must be a date and time.`, 'VALIDATION_ERROR');
    if (date.getTime() <= Date.now()) fail(400, `${label} must be in the future.`, 'VALIDATION_ERROR');
    return date;
  };

  // Quotations whose time ran out expire (the backend sweeps every few minutes).
  const expire = () => {
    for (const q of data().quotations) {
      if (q.status !== 'submitted' || new Date(q.valid_until) > new Date()) continue;
      q.status = 'expired';
      q.decided_at = nowIso();
      const request = data().requests.find((r) => r.id === q.request_id);
      if (request && request.status === 'quotation_submitted') {
        request.active_quotation_id = null;
        move(request, 'quotation_expired', { role: 'system' }, `${q.reference} expired`);
        note(request, `Quotation ${q.reference} expired.`);
      }
    }
  };

  const serializeQuotation = (q) =>
    q && {
      ...q,
      arrangements: q.arrangements.map((code) => ({ code, label: ARRANGEMENTS.find((a) => a.code === code)?.label ?? code })),
      expired: q.status === 'submitted' && new Date(q.valid_until) <= new Date(),
    };

  const actionsFor = (request, role, open) => {
    const next = Object.entries(TRANSITIONS[request.status] || {}).filter(([, roles]) => roles.includes(role)).map(([to]) => to);
    if (role === 'admin') return next;
    const actions = [];
    if (role === 'vendor') {
      if (next.includes('negotiation_accepted')) actions.push('accept_negotiation');
      if (next.includes('awaiting_customer_information')) actions.push('request_information');
      if (next.includes('vendor_declined')) actions.push('decline');
      if (QUOTABLE.includes(request.status)) actions.push(open ? 'revise_quotation' : 'submit_quotation');
      if (open) actions.push('withdraw_quotation');
    }
    if (role === 'customer') {
      if (request.status === 'awaiting_customer_information') actions.push('provide_information');
      if (open && request.status === 'quotation_submitted') actions.push('accept_quotation', 'request_revision', 'reject_quotation');
      if (next.includes('customer_cancelled') && !request.order_id) actions.push('cancel');
    }
    if (next.includes('disputed')) actions.push('dispute');
    if (CHAT_OPEN.includes(request.status)) actions.push('send_message');
    return actions;
  };

  const serialize = (request, side, { list = false } = {}) => {
    const vendor = findVendor(request.vendor_id);
    const customer = findCustomer(request.customer_id);
    const quotations = data().quotations.filter((q) => q.request_id === request.id).sort((a, b) => b.version - a.version);
    const open = quotations.find((q) => q.status === 'submitted') || null;
    const district = request.destination_district ? districtByCode(request.destination_district) : null;
    const order = request.order_id ? getState().orders.find((o) => o.id === request.order_id) : null;
    const { messages: _m, unread_by_customer: uc, unread_by_vendor: uv, customer_read_at: _c, vendor_read_at: _v, active_quotation_id: _a, quotations_count: _q, ...rest } = request;
    const out = {
      ...rest,
      status_label: STATUS_LABELS[request.status] || request.status,
      vendor: vendor ? { id: vendor.id, name: vendor.name, avatar_url: vendor.avatar_url || null, ...(side === 'admin' ? { phone: vendor.phone || '' } : {}) } : { id: request.vendor_id },
      customer: customer ? { id: customer.id, name: customer.name || 'Customer', ...(side !== 'customer' ? { phone: customer.phone_number || '' } : {}) } : { id: request.customer_id },
      destination_district: district ? { code: district.code, name: district.name } : null,
      trigger_messages: request.trigger_reasons.map((r) => TRIGGER_MESSAGES[r]).filter(Boolean),
      active_quotation: serializeQuotation(open),
      conversation_id: request.messages.length ? `conv-${request.id}` : null,
      unread_count: side === 'customer' ? uc : side === 'vendor' ? uv : 0,
      chat_open: CHAT_OPEN.includes(request.status),
      allowed_actions: actionsFor(request, side, open),
      can_checkout: side === 'customer' && request.status === 'quotation_accepted' && !request.order_id,
    };
    if (list) {
      delete out.status_history;
      return out;
    }
    return {
      ...out,
      quotations: quotations.map(serializeQuotation),
      order: order
        ? { id: order.id, order_number: order.order_number, status: order.status, payment_status: order.payment_status, total_rwf: order.total_rwf, delivery_fee_rwf: order.delivery_fee_rwf, payout_on_hold: request.status === 'disputed' }
        : null,
      refunds: [],
      arrangement_options: ARRANGEMENTS,
      quotation_max_valid_hours: data().settings.quotation_validity_hours,
    };
  };

  const list = (rows, side, query) => {
    const scope = query.get('scope');
    const status = query.get('status');
    const filtered = rows
      .filter((r) => (scope === 'open' ? r.is_active : scope === 'closed' ? !r.is_active : true))
      .filter((r) => !status || r.status === status)
      .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    const limit = Math.min(Math.max(Number(query.get('limit')) || 20, 1), 100);
    const page = Math.max(Number(query.get('page')) || 1, 1);
    return { items: filtered.slice((page - 1) * limit, page * limit).map((r) => serialize(r, side, { list: true })), total: filtered.length, page, limit };
  };

  const own = (side, account, id) =>
    data().requests.find((r) => r.id === id && r[side === 'customer' ? 'customer_id' : 'vendor_id'] === account.id) ||
    fail(404, 'Special delivery request not found.', 'SPECIAL_DELIVERY_NOT_FOUND');

  const openQuotation = (request, quotationId) => {
    expire();
    const q = data().quotations.find((x) => x.id === quotationId && x.request_id === request.id) || fail(404, 'Quotation not found.', 'QUOTATION_NOT_FOUND');
    if (q.status !== 'submitted') fail(409, `This quotation is ${q.status}, not open any more.`, 'QUOTATION_NOT_OPEN');
    return q;
  };
  const decideQuotation = (q, to, role, reason) => {
    if (!QUOTATION_TRANSITIONS.submitted[to]?.includes(role)) fail(409, `This quotation is ${q.status}, so it can't become ${to}.`, 'INVALID_QUOTATION_TRANSITION');
    Object.assign(q, { status: to, decided_at: nowIso(), decided_by_role: role, decision_note: reason || '' });
    q.status_history.push({ from: 'submitted', to, actor_role: role, reason: reason || '', at: nowIso() });
  };
  const withdrawOpen = (request, reason) => {
    const open = data().quotations.find((q) => q.request_id === request.id && q.status === 'submitted');
    if (open) decideQuotation(open, 'withdrawn', 'system', reason);
    request.active_quotation_id = null;
  };
  const tell = (request, side, title, body) => notify(side === 'customer' ? `customer:${request.customer_id}` : `vendor:${request.vendor_id}`, 'special_delivery_update', title, String(body).slice(0, 200));

  const addMessage = (request, side, message) => {
    const row = { id: `sdm-${Date.now()}-${request.messages.length}`, author_role: side, created_at: nowIso(), body: '', kind: 'text', ...message };
    request.messages.push(row);
    if (side === 'customer') request.unread_by_vendor += 1;
    if (side === 'vendor') request.unread_by_customer += 1;
    if (request.status === 'negotiation_accepted') move(request, 'negotiating', { role: 'system' }, 'First message');
    request.updated_at = nowIso();
    return row;
  };
  const view = (m, side) => ({
    id: m.id, kind: m.kind || 'text', author_role: m.author_role, mine: m.author_role === side, body: m.body || '', attachment_url: m.attachment_url || null,
    location: m.location || null, quotation_id: m.quotation_id || null, created_at: m.created_at, ...(m.author_role === side ? { read: false } : {}),
  });
  const chatReady = (side, account, id) => {
    const request = own(side, account, id);
    if (!CHAT_OPEN.includes(request.status)) {
      fail(409, request.status === 'pending_vendor_review' ? 'The chat opens once the kitchen accepts to discuss this delivery.' : 'This special delivery is closed, so the chat is read-only.', 'CHAT_CLOSED');
    }
    return request;
  };

  const chatRoutes = (prefix, side, account) => [
    ['GET', `${prefix}/:id/messages`, (r, p) => {
      const request = own(side, account(r), p.id);
      const otherReadAt = side === 'customer' ? request.vendor_read_at : request.customer_read_at;
      if (side === 'customer') { request.unread_by_customer = 0; request.customer_read_at = nowIso(); } else { request.unread_by_vendor = 0; request.vendor_read_at = nowIso(); }
      return {
        messages: request.messages.map((m) => ({ ...view(m, side), ...(m.author_role === side ? { read: Boolean(otherReadAt && otherReadAt >= m.created_at) } : {}) })),
        has_more: false,
        read_by_other_at: otherReadAt || null,
        chat_open: CHAT_OPEN.includes(request.status),
        privacy_note: PRIVACY_NOTE,
      };
    }],
    ['POST', `${prefix}/:id/messages`, (r, p) => {
      const request = chatReady(side, account(r), p.id);
      const b = r.body || {};
      let row;
      if (b.kind === 'location') {
        const lat = Number(b.latitude ?? b.location?.latitude);
        const lng = Number(b.longitude ?? b.location?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'Share a valid location.', 'VALIDATION_ERROR');
        const label = text(b.label ?? b.location?.label ?? b.body, 'label', { max: 120, label: 'The location name' });
        row = addMessage(request, side, { kind: 'location', body: label, location: { latitude: lat, longitude: lng, label } });
      } else {
        const body = text(b.body ?? b.message, 'body', { max: 2000, required: true, label: 'The message' });
        row = addMessage(request, side, { body });
      }
      return { message: view(row, side) };
    }],
    ['POST', `${prefix}/:id/attachments`, (r, p) => {
      const request = chatReady(side, account(r), p.id);
      const file = r.body?.get?.('image');
      if (!file) fail(400, 'Choose an image to send.', 'VALIDATION_ERROR');
      const caption = text(r.body.get('body') ?? r.body.get('caption') ?? '', 'caption', { max: 300, label: 'The caption' });
      // The photo stays in this browser (a real upload goes to the server).
      const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : null;
      return { message: view(addMessage(request, side, { kind: 'image', body: caption, attachment_url: url }), side) };
    }],
    ['POST', `${prefix}/:id/read`, (r, p) => {
      const request = own(side, account(r), p.id);
      if (side === 'customer') { request.unread_by_customer = 0; request.customer_read_at = nowIso(); } else { request.unread_by_vendor = 0; request.vendor_read_at = nowIso(); }
      return { ok: true };
    }],
    ['POST', `${prefix}/:id/dispute`, (r, p) => {
      const who = account(r);
      const request = own(side, who, p.id);
      const reason = text(r.body.reason, 'reason', { required: true, max: 1000, label: 'What went wrong' });
      move(request, 'disputed', { role: side }, reason, fail);
      request.dispute = { raised_by: side, reason, raised_at: nowIso(), resolution: '', resolved_at: null, resolved_by: null };
      note(request, `A dispute was opened by the ${side === 'customer' ? 'customer' : 'kitchen'}: ${reason}. Our support team will review it.`);
      notify('admin', 'special_delivery_dispute', `Special delivery dispute ${request.reference}`, reason.slice(0, 140));
      tell(request, side === 'customer' ? 'vendor' : 'customer', `Dispute opened on ${request.reference}`, reason);
      return serialize(request, side);
    }],
  ];

  const customer = (r) => me.customer(r);
  const kitchen = (r) => me.vendor(r);

  return [
    /* ------------------------------- customer ------------------------------- */
    ['GET', '/special-deliveries', (r) => list(data().requests.filter((x) => x.customer_id === customer(r).id), 'customer', r.query)],
    ['POST', '/special-deliveries', (r) => {
      const who = customer(r);
      const b = r.body || {};
      const vendor = findVendor(b.vendor_id);
      if (!vendor || vendor.status !== 'approved') fail(404, 'Kitchen not found.', 'VENDOR_NOT_FOUND');
      if (!eventOffer(vendor.id)) fail(409, "This kitchen isn't taking big-event orders right now.", 'EVENTS_UNAVAILABLE');
      const loc = b.delivery_location || {};
      const address = typeof loc.address === 'string' ? loc.address.trim() : '';
      const latitude = typeof loc.latitude === 'number' || typeof loc.latitude === 'string' ? Number(loc.latitude) : NaN;
      const longitude = typeof loc.longitude === 'number' || typeof loc.longitude === 'string' ? Number(loc.longitude) : NaN;
      if (!address) fail(400, 'delivery_location.address is required.', 'VALIDATION_ERROR');
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) fail(400, 'delivery_location latitude and longitude must be numbers.', 'VALIDATION_ERROR');
      const eventAt = futureDate(b.event_at, 'The event date');
      if (eventAt.getTime() < Date.now() + MIN_LEAD_HOURS * HOUR) fail(400, `Big events must be at least ${MIN_LEAD_HOURS / 24} days away.`, 'VALIDATION_ERROR');
      const requestedAt = b.requested_delivery_at ? futureDate(b.requested_delivery_at, 'The delivery time') : eventAt;
      if (requestedAt > eventAt) fail(400, 'The delivery time must be before or at the start of the event.', 'VALIDATION_ERROR');
      let guests = null;
      if (b.guests != null && b.guests !== '') {
        guests = Number(b.guests);
        if (!Number.isInteger(guests) || guests < 1 || guests > 100000) fail(400, 'guests must be a whole number from 1 to 100,000.', 'VALIDATION_ERROR');
      }
      const price = priceBigEventDelivery(getState(), vendor, { latitude, longitude });
      if (price.status === 'unavailable') fail(409, price.message, 'BIG_EVENT_DELIVERY_UNAVAILABLE');
      if (price.status === 'automatic') {
        fail(409, `This destination has an automatic delivery fee of ${rwf(price.fee_rwf)}, so no special arrangement is needed. Book the event directly.`, 'AUTOMATIC_PRICE_AVAILABLE');
      }
      const existing = data().requests.find((x) => x.customer_id === who.id && x.vendor_id === vendor.id && x.is_active);
      if (existing) {
        fail(409, `You already have an open special delivery request with this kitchen (${existing.reference}). Continue that one, or cancel it first.`, 'ACTIVE_REQUEST_EXISTS', { request_id: existing.id });
      }
      const pkg = eventOffer(vendor.id).packages.find((x) => x.id === b.package_id);
      data().seq += 1;
      const now = nowIso();
      const request = {
        id: `sd-${data().seq}`, reference: `SD-${String(data().seq).padStart(6, '0')}`, customer_id: who.id, vendor_id: vendor.id, status: 'pending_vendor_review', is_active: true,
        event: { package_id: pkg?.id || '', package_name: pkg?.name || '', guests, event_at: eventAt.toISOString(), description: text(b.event_description, 'event_description', { max: 500, label: 'The event description' }) },
        delivery_location: { address: address.slice(0, 200), latitude, longitude, note: '', neighborhood: '' },
        destination_district: price.destination_district?.code ?? null,
        pickup: { latitude: vendor.latitude, longitude: vendor.longitude },
        route: { distance_m: price.distance_m, distance_source: price.distance_source, duration_minutes: price.duration_minutes },
        trigger_reasons: price.reasons, calculated_fee_rwf: price.calculated_fee_rwf, auto_ceiling_rwf: price.ceiling_rwf,
        requested_delivery_at: requestedAt.toISOString(), instructions: text(b.instructions, 'instructions', { label: 'Delivery instructions' }),
        info_request: '', decline_reason: '', cancel_reason: '', dispute: null, agreed_fee_rwf: null, agreed_at: null, accepted_quotation_id: null,
        active_quotation_id: null, order_id: null, quotations_count: 0, unread_by_customer: 0, unread_by_vendor: 0, customer_read_at: null, vendor_read_at: null,
        status_history: [{ from: null, to: 'pending_vendor_review', actor_role: 'customer', reason: price.reasons.join(', '), at: now }],
        messages: [],
        created_at: now,
        updated_at: now,
      };
      data().requests.push(request);
      tell(request, 'vendor', `Special delivery request ${request.reference}`, `${who.name || 'A customer'} asks for a big-event delivery to ${address}. Review it to accept, ask for details or decline.`);
      return serialize(request, 'customer');
    }],
    ['GET', '/special-deliveries/:id', (r, p) => { expire(); return serialize(own('customer', customer(r), p.id), 'customer'); }],
    ['POST', '/special-deliveries/:id/cancel', (r, p) => {
      const request = own('customer', customer(r), p.id);
      if (request.order_id) fail(409, 'This agreement is part of an order. Cancel the order instead.', 'REQUEST_HAS_ORDER');
      const reason = text(r.body.reason, 'reason', { max: 500, label: 'The reason' });
      if (!TRANSITIONS[request.status]?.customer_cancelled?.includes('customer')) move(request, 'customer_cancelled', { role: 'customer' }, reason, fail);
      withdrawOpen(request, 'Request cancelled by the customer');
      move(request, 'customer_cancelled', { role: 'customer' }, reason, fail);
      request.cancel_reason = reason;
      note(request, `The customer cancelled this special delivery request${reason ? `: ${reason}` : '.'}`);
      tell(request, 'vendor', 'Special delivery cancelled', `${request.reference} was cancelled by the customer.`);
      return serialize(request, 'customer');
    }],
    ['POST', '/special-deliveries/:id/information', (r, p) => {
      const who = customer(r);
      const request = own('customer', who, p.id);
      const message = text(r.body.message, 'message', { required: true, label: 'Your answer' });
      move(request, 'pending_vendor_review', { role: 'customer' }, 'Customer provided information', fail);
      addMessage(request, 'customer', { body: message });
      tell(request, 'vendor', `More details for ${request.reference}`, message);
      return serialize(request, 'customer');
    }],
    ['POST', '/special-deliveries/:id/quotations/:quotation_id/accept', (r, p) => {
      const request = own('customer', customer(r), p.id);
      const q = openQuotation(request, p.quotation_id);
      move(request, 'quotation_accepted', { role: 'customer' }, `Accepted ${q.reference} (${rwf(q.fee_rwf)})`, fail);
      decideQuotation(q, 'accepted', 'customer', 'Accepted by the customer');
      Object.assign(request, { agreed_fee_rwf: q.fee_rwf, agreed_at: nowIso(), accepted_quotation_id: q.id, active_quotation_id: null });
      note(request, `The customer accepted quotation ${q.reference}: delivery fee ${rwf(q.fee_rwf)}.`);
      tell(request, 'vendor', `Quotation ${q.reference} accepted`, `The customer agreed to ${rwf(q.fee_rwf)} for delivery. They can now book and pay the event.`);
      return serialize(request, 'customer');
    }],
    ...[['request-revision', 'quotation_revision_requested', 'asked for a different price'], ['reject', 'quotation_rejected', 'rejected the quotation']].map(([path, to, verb]) => [
      'POST', `/special-deliveries/:id/quotations/:quotation_id/${path}`, (r, p) => {
        const request = own('customer', customer(r), p.id);
        const q = openQuotation(request, p.quotation_id);
        const reason = text(r.body.note ?? r.body.reason, 'note', { max: 500, label: 'The note' });
        move(request, to, { role: 'customer' }, reason, fail);
        decideQuotation(q, 'rejected', 'customer', reason || verb);
        request.active_quotation_id = null;
        note(request, `The customer ${verb} (${q.reference}, ${rwf(q.fee_rwf)})${reason ? `: ${reason}` : '.'}`);
        tell(request, 'vendor', `Customer ${verb}`, `${request.reference}: ${reason || 'Open the chat to continue.'}`);
        return serialize(request, 'customer');
      },
    ]),
    ...chatRoutes('/special-deliveries', 'customer', customer),

    /* -------------------------------- kitchen -------------------------------- */
    ['GET', '/vendor/special-deliveries', (r) => { expire(); return list(data().requests.filter((x) => x.vendor_id === kitchen(r).id), 'vendor', r.query); }],
    ['GET', '/vendor/special-deliveries/:id', (r, p) => { expire(); return serialize(own('vendor', kitchen(r), p.id), 'vendor'); }],
    ['POST', '/vendor/special-deliveries/:id/accept-negotiation', (r, p) => {
      const vendor = kitchen(r);
      const request = own('vendor', vendor, p.id);
      const message = text(r.body.message, 'message', { label: 'The message' });
      move(request, 'negotiation_accepted', { role: 'vendor' }, 'Kitchen accepted to negotiate', fail);
      note(request, `${vendor.name || 'The kitchen'} is open to arranging this delivery. Discuss the details here; the price is only agreed through a formal quotation.`);
      if (message) addMessage(request, 'vendor', { body: message });
      tell(request, 'customer', `${vendor.name || 'The kitchen'} will discuss your delivery`, `Special delivery ${request.reference}: open the chat to arrange the delivery.`);
      return serialize(request, 'vendor');
    }],
    ['POST', '/vendor/special-deliveries/:id/request-information', (r, p) => {
      const vendor = kitchen(r);
      const request = own('vendor', vendor, p.id);
      const question = text(r.body.message, 'message', { required: true, label: 'Your question' });
      move(request, 'awaiting_customer_information', { role: 'vendor' }, question, fail);
      request.info_request = question;
      request.messages.push({ id: `sdm-${Date.now()}`, kind: 'text', author_role: 'vendor', body: question, created_at: nowIso() });
      request.unread_by_customer += 1;
      tell(request, 'customer', `${vendor.name || 'The kitchen'} needs more details`, question);
      return serialize(request, 'vendor');
    }],
    ['POST', '/vendor/special-deliveries/:id/decline', (r, p) => {
      const vendor = kitchen(r);
      const request = own('vendor', vendor, p.id);
      const reason = text(r.body.reason, 'reason', { required: true, max: 500, label: 'The reason' });
      if (!TRANSITIONS[request.status]?.vendor_declined?.includes('vendor')) move(request, 'vendor_declined', { role: 'vendor' }, reason, fail);
      withdrawOpen(request, 'Request declined by the kitchen');
      move(request, 'vendor_declined', { role: 'vendor' }, reason, fail);
      request.decline_reason = reason;
      if (request.messages.length) note(request, `The kitchen declined this delivery: ${reason}`);
      tell(request, 'customer', `${vendor.name || 'The kitchen'} declined your special delivery`, `${request.reference}: ${reason}`);
      return serialize(request, 'vendor');
    }],
    ['POST', '/vendor/special-deliveries/:id/quotations', (r, p) => {
      expire();
      const vendor = kitchen(r);
      const request = own('vendor', vendor, p.id);
      const b = r.body || {};
      if (!QUOTABLE.includes(request.status)) {
        fail(409, `A quotation can't be submitted while the request is "${STATUS_LABELS[request.status]}". Accept to negotiate first.`, 'INVALID_TRANSITION');
      }
      const fee = typeof b.fee_rwf === 'number' || typeof b.fee_rwf === 'string' ? Number(b.fee_rwf) : NaN;
      if (b.fee_rwf === '' || !Number.isInteger(fee) || fee < 1 || fee > 10000000) fail(400, 'The delivery fee must be a whole number of RWF from 1 to 10,000,000.', 'VALIDATION_ERROR');
      const proposedAt = futureDate(b.proposed_delivery_at ?? request.requested_delivery_at, 'The delivery date and time');
      if (proposedAt > new Date(request.event.event_at)) fail(400, 'The delivery must arrive before or at the start of the event.', 'VALIDATION_ERROR');
      const codes = ARRANGEMENTS.map((a) => a.code);
      const arrangements = [...new Set(Array.isArray(b.arrangements) ? b.arrangements : b.arrangement ? [b.arrangement] : [])];
      if (!arrangements.length || arrangements.some((c) => !codes.includes(c))) {
        fail(400, 'Say how the delivery will be arranged (own vehicle, rented vehicle, third-party transport, multiple trips or other).', 'VALIDATION_ERROR');
      }
      const description = text(b.arrangement_description, 'arrangement_description', { required: true, label: 'The delivery arrangement' });
      const conditions = text(b.conditions, 'conditions', { label: 'The conditions' });
      const maxHours = data().settings.quotation_validity_hours;
      let hours = maxHours;
      if (b.valid_hours != null && b.valid_hours !== '') {
        hours = Number(b.valid_hours);
        if (!Number.isInteger(hours) || hours < 1 || hours > maxHours) fail(400, `A quotation can stay valid for 1 to ${maxHours} hours.`, 'VALIDATION_ERROR');
      }
      const validUntil = new Date(Math.min(Date.now() + hours * HOUR, proposedAt.getTime()));
      const previous = data().quotations.find((q) => q.request_id === request.id && q.status === 'submitted');
      const version = request.quotations_count + 1;
      const reference = `${request.reference}-Q${version}`;
      move(request, 'quotation_submitted', { role: 'vendor' }, `${previous ? 'Revised' : 'Submitted'} ${reference}: ${rwf(fee)}`, fail);
      if (previous) decideQuotation(previous, 'superseded', 'vendor', `Replaced by ${reference}`);
      request.quotations_count = version;
      const now = nowIso();
      const quotation = {
        id: `sdq-${request.id}-${version}`, request_id: request.id, reference, version, status: 'submitted', fee_rwf: fee,
        destination: { address: request.delivery_location.address, latitude: request.delivery_location.latitude, longitude: request.delivery_location.longitude },
        proposed_delivery_at: proposedAt.toISOString(), arrangements, arrangement_description: description, conditions,
        valid_until: validUntil.toISOString(), submitted_at: now, decided_at: null, decision_note: '',
        status_history: [{ from: 'draft', to: 'submitted', actor_role: 'vendor', at: now }],
      };
      data().quotations.push(quotation);
      request.active_quotation_id = quotation.id;
      addMessage(request, 'vendor', { kind: 'quotation', quotation_id: quotation.id, body: `${previous ? 'Revised quotation' : 'Quotation'} ${reference}: ${rwf(fee)} for delivery.` });
      tell(request, 'customer', `${previous ? 'Revised quotation' : 'Delivery quotation'} from ${vendor.name || 'the kitchen'}`, `${reference}: ${rwf(fee)}. Accept, ask for another price or reject it.`);
      return serialize(request, 'vendor');
    }],
    ['POST', '/vendor/special-deliveries/:id/quotations/:quotation_id/withdraw', (r, p) => {
      const request = own('vendor', kitchen(r), p.id);
      const q = openQuotation(request, p.quotation_id);
      const reason = text(r.body.reason, 'reason', { max: 500, label: 'The reason' });
      decideQuotation(q, 'withdrawn', 'vendor', reason);
      move(request, 'negotiating', { role: 'vendor' }, `Withdrew ${q.reference}`, fail);
      request.active_quotation_id = null;
      note(request, `The kitchen withdrew quotation ${q.reference}${reason ? `: ${reason}` : '.'}`);
      tell(request, 'customer', 'Quotation withdrawn', `${q.reference} was withdrawn by the kitchen.`);
      return serialize(request, 'vendor');
    }],
    ...chatRoutes('/vendor/special-deliveries', 'vendor', kitchen),

    /* --------------------------- kitchen coverage --------------------------- */
    ['GET', '/vendor/delivery-coverage', (r) => coverageView(kitchen(r))],
    ['PUT', '/vendor/delivery-coverage', (r) => {
      const vendor = kitchen(r);
      const b = r.body || {};
      if (['fee_rwf', 'delivery_fee_rwf', 'starting_fee_rwf', 'per_meter_rwf', 'auto_ceiling_rwf', 'min_fee_rwf'].some((f) => b[f] !== undefined)) {
        fail(403, 'Delivery prices are set by KitchenLink. You can only choose where you deliver.', 'PRICING_NOT_EDITABLE');
      }
      if (b.big_event_enabled !== undefined && typeof b.big_event_enabled !== 'boolean') fail(400, 'big_event_enabled must be true or false.', 'VALIDATION_ERROR');
      const raw = Array.isArray(b.areas) ? b.areas : [];
      if (raw.length > COVERAGE_LIMITS.areas) fail(400, `Add at most ${COVERAGE_LIMITS.areas} coverage areas.`, 'VALIDATION_ERROR');
      const seen = new Set();
      const areas = [];
      raw.forEach((a, i) => {
        const id = typeof a?.id === 'string' && /^[a-z0-9]{4,24}$/.test(a.id) ? a.id : Math.random().toString(36).slice(2, 12);
        if (a?.kind === 'district') {
          const d = districtByCode(a.district) || fail(400, `Coverage area ${i + 1}: choose a district from the list.`, 'VALIDATION_ERROR');
          if (seen.has(d.code)) return;
          seen.add(d.code);
          areas.push({ id, kind: 'district', district: d.code, label: d.name, latitude: null, longitude: null, radius_km: null });
        } else if (a?.kind === 'radius') {
          const radius = Number(a.radius_km);
          const [min, max] = COVERAGE_LIMITS.radius_km;
          if (!Number.isFinite(radius) || radius < min || radius > max) fail(400, `Coverage area ${i + 1}: the distance must be from ${min} to ${max} km.`, 'VALIDATION_ERROR');
          const hasCentre = a.latitude != null && a.latitude !== '' && a.longitude != null && a.longitude !== '';
          const r1 = Math.round(radius * 10) / 10;
          const label = typeof a.label === 'string' ? a.label.trim().slice(0, 60) : '';
          areas.push({
            id, kind: 'radius', district: null, latitude: hasCentre ? Number(a.latitude) : null, longitude: hasCentre ? Number(a.longitude) : null, radius_km: r1,
            label: label || (hasCentre ? `Within ${r1} km` : `Within ${r1} km of my kitchen`),
          });
        } else {
          fail(400, `Coverage area ${i + 1}: kind must be 'district' or 'radius'.`, 'VALIDATION_ERROR');
        }
      });
      const enabled = b.big_event_enabled === true;
      if (enabled && !areas.length) fail(400, 'Add at least one place you deliver to before turning big-event delivery on.', 'VALIDATION_ERROR');
      data().coverage[vendor.id] = { big_event_enabled: enabled, areas, updated_at: nowIso() };
      return coverageView(vendor);
    }],
    ['GET', '/vendor/delivery-coverage/check', (r) => {
      const lat = Number(r.query.get('lat') ?? r.query.get('latitude'));
      const lng = Number(r.query.get('lng') ?? r.query.get('longitude'));
      if (!r.query.get('lat') || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        fail(400, 'lat and lng must be valid coordinates.', 'VALIDATION_ERROR');
      }
      return checkCoverage(getState(), kitchen(r), lat, lng);
    }],

    /* --------------------------------- admin --------------------------------- */
    ['GET', '/admin/settings/big-event-delivery', (r) => { admin(r); return settingsView(); }],
    ['PUT', '/admin/settings/big-event-delivery', (r) => {
      admin(r);
      const b = r.body || {};
      const s = { ...data().settings };
      const num = (field, min, max, whole = true) => {
        if (b[field] === undefined || b[field] === '' || b[field] === null) return;
        const n = typeof b[field] === 'number' || typeof b[field] === 'string' ? Number(b[field]) : NaN;
        if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n))) fail(400, `${field} must be ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}.`, 'VALIDATION_ERROR');
        s[field] = n;
      };
      if (b.enabled !== undefined) {
        if (typeof b.enabled !== 'boolean') fail(400, 'enabled must be true or false.', 'VALIDATION_ERROR');
        s.enabled = b.enabled;
      }
      num('starting_fee_rwf', 0, 1000000);
      num('per_meter_rwf', 0, 100, false);
      num('min_fee_rwf', 0, 1000000);
      num('auto_ceiling_rwf', 0, 5000000);
      num('quotation_validity_hours', 1, 24 * 14);
      if (s.auto_ceiling_rwf < s.starting_fee_rwf) fail(400, 'The automatic ceiling must be at least the starting fee.', 'VALIDATION_ERROR');
      data().settings = s;
      data().saved_at = nowIso();
      return settingsView();
    }],
    ['GET', '/admin/special-deliveries', (r) => {
      admin(r);
      const search = (r.query.get('search') || '').trim().toLowerCase();
      const vendorId = r.query.get('vendor_id');
      const customerId = r.query.get('customer_id');
      const rows = data().requests.filter((x) =>
        (!search || x.reference.toLowerCase().includes(search)) && (!vendorId || x.vendor_id === vendorId) && (!customerId || x.customer_id === customerId));
      return list(rows, 'admin', r.query);
    }],
    ['GET', '/admin/special-deliveries/:id', (r, p) => {
      admin(r);
      const request = data().requests.find((x) => x.id === p.id) || fail(404, 'Special delivery request not found.', 'SPECIAL_DELIVERY_NOT_FOUND');
      return { ...serialize(request, 'admin'), messages: request.messages.map((m) => ({ ...view(m, null), mine: false })) };
    }],
    ['POST', '/admin/special-deliveries/:id/resolve-dispute', (r, p) => {
      admin(r);
      const request = data().requests.find((x) => x.id === p.id) || fail(404, 'Special delivery request not found.', 'SPECIAL_DELIVERY_NOT_FOUND');
      const outcomes = ['completed', 'customer_cancelled', 'delivery_confirmed'];
      const b = r.body || {};
      if (!outcomes.includes(b.outcome)) fail(400, `outcome must be one of: ${outcomes.join(', ')}.`, 'VALIDATION_ERROR');
      if (request.status !== 'disputed') fail(409, 'Only a special delivery in dispute can be resolved.', 'INVALID_TRANSITION');
      const resolution = text(b.resolution, 'resolution', { required: true, label: 'The resolution' });
      const raw = b.fee_reduction_rwf ?? b.refund_rwf;
      const reduction = raw == null || raw === '' ? 0 : Number(raw);
      if (!Number.isInteger(reduction) || reduction < 0) fail(400, 'The delivery fee reduction must be a whole number of RWF (0 for none).', 'VALIDATION_ERROR');
      if (b.outcome === 'customer_cancelled' && reduction > 0) fail(400, 'Cancelling refunds what the customer paid automatically; leave the fee reduction empty.', 'VALIDATION_ERROR');
      const order = request.order_id ? getState().orders.find((o) => o.id === request.order_id) : null;
      if (reduction > 0) {
        if (!order) fail(409, 'There is no order for this agreement, so there is nothing to refund.', 'NO_ORDER');
        if (reduction > order.delivery_fee_rwf) fail(400, `The reduction can be at most the delivery fee (${rwf(order.delivery_fee_rwf)}).`, 'VALIDATION_ERROR');
        order.delivery_fee_rwf -= reduction;
        order.total_rwf -= reduction;
      }
      move(request, b.outcome, { role: 'admin' }, resolution, fail);
      Object.assign(request.dispute, { resolution, resolved_at: nowIso(), resolved_by: 'admin', fee_reduced_by_rwf: reduction, refund_rwf: reduction });
      if (b.outcome === 'customer_cancelled' && order && order.status !== 'cancelled') {
        order.status = 'cancelled';
        order.cancel_reason = `Special delivery ${request.reference} cancelled by support: ${resolution}`;
      }
      const extra = reduction ? ` The delivery fee was reduced by ${rwf(reduction)}.` : '';
      note(request, `Support resolved the dispute: ${resolution}${extra}`);
      tell(request, 'customer', `Dispute resolved: ${request.reference}`, `${resolution}${extra}`);
      tell(request, 'vendor', `Dispute resolved: ${request.reference}`, `${resolution}${extra}`);
      return serialize(request, 'admin');
    }],
  ];

  function coverageView(vendor) {
    const s = data().settings;
    return {
      coverage: coverageOf(getState(), vendor.id),
      kitchen: { latitude: vendor.latitude ?? null, longitude: vendor.longitude ?? null },
      districts: DISTRICTS.map(publicDistrict),
      limits: { areas: COVERAGE_LIMITS.areas, radius_km: COVERAGE_LIMITS.radius_km },
      platform_pricing: {
        starting_fee_rwf: s.starting_fee_rwf, per_meter_rwf: s.per_meter_rwf, min_fee_rwf: s.min_fee_rwf, auto_ceiling_rwf: s.auto_ceiling_rwf, automatic_pricing_enabled: s.enabled,
      },
    };
  }

  function settingsView() {
    return { ...data().settings, saved: Boolean(data().saved_at), updated_at: data().saved_at };
  }
}
