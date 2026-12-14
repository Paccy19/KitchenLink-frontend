/**
 * Normalisation layer: raw backend payloads (snake_case, tolerant to minor
 * contract drift) → camelCase view-models used by the UI.
 *
 * @module api/normalize
 */

import { orderingRulesFor, toVendorTypeCode, vendorTypeLabel } from '../data/vendorTypes';

/** @param {any} value */
export const toNumber = (value, fallback = 0) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const match = value.replace(',', '.').match(/-?\d+(\.\d+)?/);
    if (match) return Number(match[0]);
  }
  return fallback;
};

const toBool = (value, fallback = true) =>
  typeof value === 'boolean' ? value : fallback;

const toText = (...values) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return '';
};

/** Format a price the way the spec requires: `RWF 2,500`. */
export const formatRwf = (amount) =>
  `RWF ${toNumber(amount, 0).toLocaleString('en-US')}`;

/** "20–30 min" → 30 (upper bound), 25 → 25. Used for prep-time sorting. */
export const prepTimeMinutes = (value) => {
  if (typeof value === 'number') return value;
  const text = String(value ?? '');
  if (!text) return 0;
  const matches = [...text.matchAll(/\d+/g)].map((m) => Number(m[0]));
  if (!matches.length) return 0;
  return matches[matches.length - 1];
};

const formatPrepTime = (value) => {
  if (typeof value === 'number') return `${value} min`;
  const text = toText(value);
  if (!text) return '—';
  return /\d/.test(text) && !/min|hour|h\b/i.test(text) ? `${text} min` : text;
};

/**
 * @param {import('./types').RawCategory} raw
 * @returns {{id:string, name:string, slug:string, iconUrl:string, description:string, vendorCount:number}}
 */
export function normalizeCategory(raw = {}) {
  const name = toText(raw.name, raw.title, raw.label, 'Category');
  return {
    id: toText(raw.id, raw.slug, name.toLowerCase()),
    name,
    slug: toText(raw.slug, raw.id, name.toLowerCase()),
    iconUrl: toText(raw.icon_url, raw.icon, raw.image_url, raw.emoji),
    description: toText(raw.description),
    vendorCount: toNumber(raw.vendor_count ?? raw.count, 0),
  };
}

/**
 * Normalise a vendor "Tomorrow's Special" announcement.
 * @param {import('./types').RawVendorSpecial} raw
 */
export function normalizeSpecial(raw = {}) {
  if (!raw || (!raw.text && !raw.delivery_at)) return null;
  return {
    text: toText(raw.text),
    cutoffAt: toText(raw.cutoff_at),
    deliveryAt: toText(raw.delivery_at),
    isActive: Boolean(raw.is_active),
    isOrderable: Boolean(raw.is_orderable),
    updatedAt: toText(raw.updated_at),
  };
}

/**
 * @param {import('./types').RawVendorSummary} raw
 * @returns {Object} Vendor view-model
 */
export function normalizeVendor(raw = {}) {
  const name = toText(raw.name, raw.vendor_name, raw.title, 'Kitchen');
  const prepRaw = raw.estimated_prep_time ?? raw.prep_time ?? raw.preparation_time ?? raw.prepTime;
  return {
    id: toText(raw.id, raw.vendor_id, raw.slug),
    name,
    type: toText(raw.vendor_type_label, vendorTypeLabel(raw.vendor_type ?? raw.type ?? raw.kitchen_type)),
    typeCode: toVendorTypeCode(raw.vendor_type ?? raw.type ?? raw.kitchen_type),
    // Browse categories it sells (its main type's, then its active departments'):
    // 'restaurant' | 'coffee' | 'bakery' | 'juice_bar' | 'bar' | 'desserts'.
    offerings: Array.isArray(raw.offerings) ? raw.offerings.filter((code) => typeof code === 'string' && code) : [],
    // In a ?category list only through a department (e.g. a restaurant with a bakery).
    matchedByDepartment: toBool(raw.matched_by_department ?? raw.matchedByDepartment, false),
    // 'food' kitchen or 'grocery' shop.
    service: raw.service === 'grocery' ? 'grocery' : 'food',
    // How this kitchen type takes orders (advance-only, notice, limits).
    ordering: orderingRulesFor(raw.ordering, raw.vendor_type ?? raw.type ?? raw.kitchen_type),
    advanceOnly: raw.advance_only != null ? Boolean(raw.advance_only) : !orderingRulesFor(raw.ordering, raw.vendor_type ?? raw.type ?? raw.kitchen_type).orderNow,
    rating: Number(toNumber(raw.rating ?? raw.average_rating, 0).toFixed(2)),
    reviewsCount: toNumber(raw.reviews_count ?? raw.reviewsCount ?? raw.rating_count, 0),
    distanceKm: Number(toNumber(raw.distance_km ?? raw.distance, 0).toFixed(1)),
    prepTime: formatPrepTime(prepRaw),
    prepTimeMinutes: prepTimeMinutes(prepRaw),
    deliveryAvailable: toBool(raw.delivery_available ?? raw.delivery, true),
    // Takes orders anywhere in Rwanda (big events), bringing far orders itself.
    nationwide: toBool(raw.nationwide, false),
    // Big Event list only: the kitchen's event offer and the quote for the
    // customer's guest count (raw API shape, see backend config/eventPackages.js).
    event: raw.event ?? null,
    isOpen: toBool(raw.is_open ?? raw.open ?? raw.is_open_now, true),
    isNearby: toBool(raw.is_nearby, false),
    hasDistance: raw.distance_km != null || raw.distance != null,
    bannerUrl: toText(
      raw.banner_image_url, raw.banner_url, raw.cover_image, raw.coverImage, raw.image_url, raw.banner,
    ),
    avatarUrl: toText(raw.avatar_url, raw.logo_url, raw.avatarImage, raw.avatar),
    neighborhood: toText(
      raw.neighborhood,
      raw.location?.neighborhood,
      typeof raw.location === 'string' ? raw.location : '',
      raw.area,
      raw.address,
      'Kigali',
    ),
    description: toText(raw.description, raw.tagline, raw.summary),
    deliveryFee: toNumber(raw.delivery_fee ?? raw.deliveryFee, 0),
    minimumOrder: toNumber(raw.minimum_order ?? raw.minOrder, 0),
    special: normalizeSpecial(raw.special),
    operatingHours: toText(raw.operating_hours, raw.operatingHours, ''),
    tags: Array.isArray(raw.categories)
      ? raw.categories.map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean)
      : Array.isArray(raw.tags) ? raw.tags : [],
    coordinates: raw.coordinates
      ? { lat: toNumber(raw.coordinates.lat), lng: toNumber(raw.coordinates.lng) }
      : raw.location && (raw.location.latitude != null || raw.location.longitude != null)
        ? { lat: toNumber(raw.location.latitude), lng: toNumber(raw.location.longitude) }
      : null,
  };
}

function normalizeDishOptions(rawOptions) {
  const groups = new Map();
  for (const option of Array.isArray(rawOptions) ? rawOptions : []) {
    if (!option || typeof option !== 'object') continue;
    const groupName = toText(option.group_name, option.name, option.label, 'Options');
    const choices = Array.isArray(option.choices)
      ? option.choices
      : Array.isArray(option.items)
        ? option.items
        : [option.name];
    const normalizedChoices = choices
      .map((choice) =>
        typeof choice === 'object'
          ? toText(choice?.name, choice?.label, choice?.value)
          : toText(choice),
      )
      .filter(Boolean);
    if (!normalizedChoices.length) continue;
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName).push(...normalizedChoices);
  }
  return [...groups.entries()].map(([name, choices]) => ({
    name,
    choices: [...new Set(choices)],
  }));
}

/**
 * @param {import('./types').RawDish} raw
 * @param {Object} [vendorRef] Optional fallback vendor reference
 * @returns {Object} Dish view-model
 */
export function normalizeDish(raw = {}, vendorRef = null) {
  const rawVendor = raw.vendor ?? vendorRef;
  const vendor =
    rawVendor && typeof rawVendor === 'object'
      ? {
          id: toText(rawVendor.id, rawVendor.vendor_id),
          name: toText(rawVendor.name, rawVendor.vendor_name),
          type: toText(rawVendor.vendor_type_label, vendorTypeLabel(rawVendor.vendor_type ?? rawVendor.type)),
          typeCode: toVendorTypeCode(rawVendor.vendor_type ?? rawVendor.type),
          // The All Dishes list says whether the kitchen is open, and when it reopens.
          isOpen: toBool(rawVendor.is_open, true),
          opensAt:
            rawVendor.opens_at && typeof rawVendor.opens_at === 'object' && rawVendor.opens_at.time
              ? { time: String(rawVendor.opens_at.time), dayOffset: Number(rawVendor.opens_at.day_offset) || 0, day: toText(rawVendor.opens_at.day) }
              : null,
        }
      : {
          id: toText(
            typeof rawVendor === 'string' ? rawVendor : vendorRef?.id,
            raw.vendor_id,
          ),
          name: toText(typeof rawVendor === 'string' ? '' : vendorRef?.name, raw.vendor_name),
          type: toText(vendorRef?.type, raw.vendor_type_label, vendorTypeLabel(raw.vendor_type)),
          typeCode: vendorRef?.typeCode || toVendorTypeCode(raw.vendor_type),
        };

  return {
    id: toText(raw.id, raw.dish_id, raw.item_id),
    name: toText(raw.name, raw.title, 'Dish'),
    description: toText(raw.description, raw.summary),
    price: toNumber(raw.price_rwf ?? raw.price ?? raw.amount, 0),
    image: toText(raw.image_url, raw.image, raw.photo_url, raw.photo),
    category: toText(raw.category, raw.category_name, raw.menu_category, raw.section, 'Menu'),
    isAvailable: toBool(raw.is_available ?? raw.available, true),
    prepTime: formatPrepTime(raw.estimated_prep_time ?? raw.prep_time ?? raw.prepTime),
    isPreorder: toBool(raw.is_preorder ?? raw.isPreorder, false),
    preorderCutoff: toText(raw.preorder_cutoff ?? raw.preorderCutoff),
    // Badges come only from the server's flags (it works them out from customer activity).
    popular: toBool(raw.is_popular ?? raw.popular, false),
    isBestSeller: toBool(raw.is_best_seller, false),
    isKitchenBestSeller: toBool(raw.is_kitchen_best_seller, false),
    isNew: toBool(raw.is_new, false),
    categoryId: toText(raw.category_id),
    // The kitchen department that prepares it (Food, Coffee …), if any.
    departmentId: toText(raw.department_id),
    // Lists may leave the options out and only say whether there are any.
    hasOptions: toBool(raw.has_options, Array.isArray(raw.options) && raw.options.length > 0),
    options: normalizeDishOptions(raw.options),
    vendor,
    rating: Number(toNumber(raw.rating, 0).toFixed(2)),
    matchedFields: Array.isArray(raw.matched_fields) ? raw.matched_fields : [],
  };
}

/** A browse category from GET /vendors/categories: { code, label, vendorCount }. */
export function normalizeVendorCategory(raw = {}) {
  return {
    code: toText(raw.code),
    label: toText(raw.label, raw.code),
    vendorCount: toNumber(raw.vendor_count ?? raw.vendorCount, 0),
  };
}

/**
 * @param {import('./types').RawVendorDetail} raw
 * @returns {Object} Vendor detail view-model (with menu)
 */
export function normalizeVendorDetail(raw = {}) {
  const vendor = normalizeVendor(raw);
  const menuGroups = Array.isArray(raw.menu) ? raw.menu : [];
  const rawMenu = menuGroups.flatMap((group) =>
    Array.isArray(group?.items)
      ? group.items.map((item) => ({ ...item, category: item.category ?? group.category }))
      : [group],
  );
  const menu = (rawMenu.length ? rawMenu : (raw.items ?? [])).map((dish) =>
    normalizeDish(dish, vendor),
  );

  const categories = Array.isArray(raw.menu_categories) && raw.menu_categories.length
    ? raw.menu_categories
    : [...new Set(menu.map((dish) => dish.category))];

  return {
    ...vendor,
    menu,
    // Guests' public reviews, with the kitchen's replies.
    reviews: (Array.isArray(raw.reviews) ? raw.reviews : []).map((r) => ({
      name: toText(r.name, 'Guest'),
      rating: toNumber(r.rating, 0),
      comment: toText(r.comment),
      reply: toText(r.reply),
      createdAt: r.created_at || null,
    })),
    // Photos of the kitchen's printed menu (to read; orders use the dishes).
    menuPhotos: (Array.isArray(raw.menu_photos) ? raw.menu_photos : [])
      .filter((p) => p && p.url)
      .map((p) => ({ id: toText(p.id), url: toText(p.url), caption: toText(p.caption) })),
    // The kitchen's services (departments), when it has any.
    departments: (Array.isArray(raw.departments) ? raw.departments : []).map((d) => ({
      id: toText(d.id),
      name: toText(d.name, 'Service'),
      categoryLabel: toText(d.category_label),
      description: toText(d.description),
    })),
    menuCategories: categories,
    tags: vendor.tags.length ? vendor.tags : categories,
  };
}

/** Convert an order returned by the customer API into the order-page shape. */
export function normalizeOrder(raw = {}) {
  const vendor = raw.vendor ?? {};
  const payment = raw.payment ?? {};
  const deliveryLocation = raw.delivery_location ?? {};
  const delivery = raw.delivery ?? {};
  const paymentMethod = raw.payment_method_label ?? payment.method_label ?? raw.payment_method ?? '';

  return {
    id: toText(raw.id, raw.order_id),
    orderNumber: toText(raw.order_number),
    createdAt: toText(raw.created_at, raw.placed_at),
    orderType: toText(raw.order_type, 'immediate'),
    orderTypeLabel: toText(raw.order_type_label, 'Immediate'),
    // 'pickup': the customer collects it at the kitchen with `pickup.code`.
    // 'vendor_delivery': the kitchen brings it (too far for delivery workers)
    // and the customer gives it the same `pickup.code`.
    fulfillment: toText(raw.fulfillment, 'delivery'),
    // 'food', 'products' or 'mixed': tracking names what is coming.
    contents: ['food', 'products', 'mixed'].includes(raw.contents)
      ? raw.contents
      : (() => {
          const items = Array.isArray(raw.items) ? raw.items : [];
          const products = items.some((i) => i.item_type === 'product');
          const food = items.some((i) => i.item_type !== 'product');
          return products && food ? 'mixed' : products ? 'products' : 'food';
        })(),
    // The kitchen's own courier (orders it delivers itself): assigned,
    // acknowledged, collected, in_transit, delivered, failed, customer_unavailable, returned.
    // How long this order takes to prepare (its slowest dish), from the server.
    prepMinutes: raw.prep_minutes ?? null,
    // What the kitchen told the customer (a delay, a dish it can't make) and the choices.
    issues: Array.isArray(raw.issues) ? raw.issues : [],
    // Changes the customer asked for once the kitchen had started, and the answers.
    changes: Array.isArray(raw.changes) ? raw.changes : [],
    kitchenCourier: raw.kitchen_courier
      ? { name: toText(raw.kitchen_courier.name), status: toText(raw.kitchen_courier.status), updatedAt: raw.kitchen_courier.updated_at ?? null }
      : null,
    // Packing before it leaves (when the kitchen packs orders): requested, packed, handed_over.
    packingStatus: toText(raw.packing?.status),
    pickup: raw.pickup
      ? {
          address: toText(raw.pickup.address),
          neighborhood: toText(raw.pickup.neighborhood),
          latitude: raw.pickup.latitude ?? null,
          longitude: raw.pickup.longitude ?? null,
          vendorPhone: toText(raw.pickup.vendor_phone),
          code: toText(raw.pickup.code),
          readyForCollection: Boolean(raw.pickup.ready_for_collection),
          collectedAt: raw.pickup.collected_at ?? null,
        }
      : null,
    scheduledFor: toText(raw.scheduled_for),
    specialText: toText(raw.special_text),
    // Big events (raw API shape): the booking, and the two-part payment
    // (deposit now, balance a day before the event). Null on other orders.
    event: raw.event ?? null,
    deposit: raw.deposit ?? null,
    vendorId: toText(vendor.id),
    vendorName: toText(vendor.name, 'Kitchen'),
    vendorType: toText(vendor.vendor_type_label, vendorTypeLabel(vendor.vendor_type)),
    vendorTypeCode: toVendorTypeCode(vendor.vendor_type),
    vendorLocation: toText(deliveryLocation.neighborhood, vendor.neighborhood),
    // The kitchen's phone: a customer who ordered can always call it.
    vendorPhone: toText(vendor.phone, raw.pickup?.vendor_phone),
    status: toText(raw.status, 'placed'),
    items: (Array.isArray(raw.items) ? raw.items : []).map((item) => ({
      id: toText(item.menu_item_id, item.id),
      dishId: toText(item.menu_item_id, item.id),
      name: toText(item.name, 'Dish'),
      price: toNumber(item.price_rwf ?? item.price),
      quantity: toNumber(item.quantity, 1),
      image: toText(item.image_url, item.image),
      selectedOptions: {},
      // The order line (for changes), and whether it can change: { mode: 'now' | 'ask' | null, reason }.
      lineId: toText(item.id),
      change: item.change ?? null,
      cancelled: item.service_status === 'cancelled',
      // Groceries: "1.5 kg" for things sold by weight, and what replaced what.
      unit: toText(item.unit, 'piece'),
      quantityLabel: toText(item.quantity_label),
      substitutedFor: toText(item.substituted_for),
      subtotal: toNumber(item.subtotal_rwf, toNumber(item.price_rwf ?? item.price) * toNumber(item.quantity, 1)),
      // "Ask me first": what the shop offers instead, waiting for the customer's answer.
      proposedSubstitute: item.proposed_substitute
        ? { name: toText(item.proposed_substitute.name), subtotal: toNumber(item.proposed_substitute.subtotal_rwf), quantityLabel: toText(item.proposed_substitute.quantity_label) }
        : null,
      // Sold by weight: what the shop weighed ("0.93 kg").
      actualLabel: toText(item.actual_label),
    })),
    service: toText(raw.service, 'food'),
    myReview: raw.my_review ?? null,
    pricing: {
      subtotal: toNumber(raw.subtotal_rwf),
      deliveryFee: toNumber(raw.delivery_fee_rwf),
      total: toNumber(raw.total_rwf),
    },
    payment: {
      method: toText(payment.method_label, paymentMethod, 'Payment'),
      methodCode: toText(payment.method, raw.payment_method),
      status: toText(raw.payment_status, payment.status, 'pending'),
      // The latest attempt: processing while a mobile money prompt is out, failed if declined.
      attempt: toText(payment.status),
      reference: toText(payment.reference),
      details: raw.payment_details ?? payment.details ?? {},
    },
    deliveryAddress: {
      title: 'Delivery location',
      street: toText(deliveryLocation.address),
      district: toText(deliveryLocation.neighborhood),
      instructions: toText(deliveryLocation.note),
    },
    driver: raw.rider?.name ? { name: raw.rider.name, phone: raw.rider.phone } : null,
    estimatedDeliveryTime: raw.order_type && raw.order_type !== 'immediate' && raw.scheduled_for
      ? `Scheduled · ${new Date(raw.scheduled_for).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
      : raw.estimated_delivery_at
        ? new Date(raw.estimated_delivery_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : raw.eta_minutes != null ? `${raw.eta_minutes} minutes` : 'Pending',
    rated: false,
    cancelReason: toText(raw.cancel_reason),
    // Money going back for a cancelled paid order (raw API shape).
    refund: raw.refund || null,
    // Food: the delivery code itself is never sent to the app, only where it
    // went (verified email or SMS). Grocery: the code is in the order (`code`).
    deliveryCode: toText(delivery.code) || '',
    deliveryCodeIssued: Boolean(delivery.code_issued),
    deliveryCodeSentVia: toText(delivery.code_sent_via) || '',
    deliveryCodeSentTo: toText(delivery.code_sent_to) || '',
    deliveryCodeNeedsChannel: Boolean(delivery.code_needs_channel),
    canResendDeliveryCode: Boolean(delivery.can_resend_code),
    otpCodeRequired: Boolean(delivery.otp_required),
    deliveryConfirmed: Boolean(delivery.otp_verified),
    deliveryStatus: toText(delivery.status),
  };
}

/** Pull the vendor array out of loosely-shaped list payloads. */
export function pickList(payload, ...keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

/**
 * A ticket in the Team inbox queue (GET /vendor/team/queue). `status` is its
 * queue stage: new | preparing | ready | picked_up | served | declined.
 * `actions` are the buttons this person gets, main one first (the server decides).
 */
export function normalizeQueueTicket(raw = {}) {
  const dest = raw.destination || {};
  return {
    id: toText(raw.id),
    orderId: toText(raw.order_id),
    orderNumber: toText(raw.order_number),
    code: toText(raw.code),
    kind: toText(raw.kind, 'preparation'),
    department: { id: raw.department?.id ?? null, name: toText(raw.department?.name, 'Kitchen') },
    status: toText(raw.status, 'new'),
    ticketStatus: toText(raw.ticket_status),
    destination: {
      kind: toText(dest.kind, 'table'),
      label: toText(dest.label),
      tableLabel: dest.table_label ?? null,
      seatNumber: dest.seat_number ?? null,
      at: dest.at ?? null,
    },
    items: (Array.isArray(raw.items) ? raw.items : []).map((item) => ({
      id: toText(item.id),
      name: toText(item.name),
      quantity: toNumber(item.quantity, 1),
      options: Array.isArray(item.options) ? item.options.filter(Boolean) : [],
      note: toText(item.note),
      takeaway: toBool(item.takeaway, false),
      serviceStatus: toText(item.service_status, 'pending'),
    })),
    note: toText(raw.note),
    otherParts: (Array.isArray(raw.other_parts) ? raw.other_parts : []).map((p) => ({ departmentName: toText(p.department_name), status: toText(p.status) })),
    waiter: raw.waiter?.name ? { id: raw.waiter.id ?? null, name: raw.waiter.name } : null,
    paused: toBool(raw.paused, false),
    createdAt: raw.created_at ?? null,
    acceptedAt: raw.accepted_at ?? null,
    acceptedBy: raw.accepted_by ?? null,
    readyAt: raw.ready_at ?? null,
    pickedUpAt: raw.picked_up_at ?? null,
    pickedUpBy: raw.picked_up_by ?? null,
    servedAt: raw.served_at ?? null,
    declined: raw.declined
      ? { reason: toText(raw.declined.reason), reasonLabel: toText(raw.declined.reason_label), note: toText(raw.declined.note), at: raw.declined.at ?? null, by: raw.declined.by ?? null }
      : null,
    actions: Array.isArray(raw.actions) ? raw.actions.filter((a) => typeof a === 'string') : [],
  };
}

/** GET /vendor/team/queue → { groups: { new, preparing, ready, declined, done }, counts, serverTime }. */
export function normalizeTeamQueue(raw = {}) {
  const groups = raw.groups || {};
  const list = (key) => (Array.isArray(groups[key]) ? groups[key] : []).map(normalizeQueueTicket);
  const counts = raw.counts || {};
  return {
    groups: { new: list('new'), preparing: list('preparing'), ready: list('ready'), declined: list('declined'), done: list('done') },
    counts: {
      new: toNumber(counts.new, 0),
      preparing: toNumber(counts.preparing, 0),
      ready: toNumber(counts.ready, 0),
      declined: toNumber(counts.declined, 0),
      done: toNumber(counts.done, 0),
      open: toNumber(counts.open, 0),
      needsAction: toNumber(counts.needs_action, 0),
    },
    serverTime: raw.server_time ?? null,
  };
}

/** A message or alert for the notification bell (GET /vendor/team/notifications). */
export function normalizeTeamNotification(raw = {}) {
  return {
    id: toText(raw.id),
    kind: raw.kind === 'message' ? 'message' : 'alert',
    alertType: raw.alert_type ?? null,
    title: toText(raw.title),
    body: toText(raw.body),
    link: toText(raw.link),
    read: toBool(raw.read, false),
    from: typeof raw.from === 'string' ? raw.from || null : raw.from?.name ?? null,
    createdAt: raw.created_at ?? null,
  };
}
