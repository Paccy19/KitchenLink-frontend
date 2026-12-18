/**
 * Vendor Dashboard API service.
 *
 * Talks to the backend `/vendor/*` endpoints with a separate vendor token
 * (`ofk_vendor_token`) so the customer session is never overwritten.
 * Normalisers convert the backend snake_case contract into the camelCase
 * view-models the dashboard components already consume.
 *
 * @module api/vendorApi
 */

import { ApiError, buildUrl } from './client';
import { notifyDataChanged } from './liveUpdates';
import { AUTH_MODE_HEADERS, authFetch, clearToken, getToken, setToken } from './authSession';
import { toVendorTypeCode, vendorTypeLabel } from '../data/vendorTypes';

export const VENDOR_TOKEN_KEY = 'ofk_vendor_token';
export const VENDOR_PROFILE_KEY = 'ofk_vendor_profile_v2';

// The kitchen's access token lives in memory only (api/authSession.js); the
// HttpOnly cookie renews it. VENDOR_TOKEN_KEY is where older versions kept it.
export const getVendorToken = () => getToken('vendor');
export const setVendorToken = (token) => setToken('vendor', token);
export const clearVendorToken = () => clearToken('vendor');

export const BLOCKED_VENDOR_CODES = ['VENDOR_SUSPENDED', 'VENDOR_REJECTED'];

export async function vendorRequest(path, { method = 'GET', body, form } = {}) {
  const url = buildUrl(path);
  const headers = { Accept: 'application/json' };
  const token = getVendorToken();

  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await authFetch('vendor', url, { method, headers, body: payload }, { token });
  } catch (error) {
    throw new ApiError('Cannot reach the KitchenLink API.', {
      path,
      cause: error,
    });
  }

  if (response.status === 401) {
    clearVendorToken();
    window.dispatchEvent(new Event('ofk:vendor-unauthorized'));
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.error?.code || '';
    const details = data?.error?.details || null;
    // Suspended/rejected vendors are signed out and shown why on the login page.
    if (BLOCKED_VENDOR_CODES.includes(code)) {
      clearVendorToken();
      window.dispatchEvent(
        new CustomEvent('ofk:vendor-blocked', {
          detail: { ...details, code, message: data?.error?.message || '' },
        }),
      );
    }
    // Pending vendors trying an action get the "documents under review" popup.
    if (code === 'VENDOR_PENDING_REVIEW') {
      window.dispatchEvent(new Event('ofk:vendor-pending-review'));
    }
    throw new ApiError(
      data?.error?.message || data?.message || `Request failed (${response.status}).`,
      { status: response.status, path, code, details },
    );
  }
  notifyDataChanged(method, path);
  return data;
}

/**
 * POST /vendor/auth/staff-login — a kitchen employee's username (or phone /
 * email) and the password their administrator gave them. A plain fetch: a
 * wrong password must not sign anyone else out (vendorRequest would on 401).
 */
export async function staffLogin(username, password) {
  let response;
  try {
    response = await fetch(buildUrl('/vendor/auth/staff-login'), {
      method: 'POST',
      // The answer trusts this browser: it sets the kitchen's session cookie.
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...AUTH_MODE_HEADERS },
      body: JSON.stringify({ username, password }),
    });
  } catch (error) {
    throw new ApiError('Cannot reach the KitchenLink API.', { path: '/vendor/auth/staff-login', cause: error });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data?.error?.message || `Sign-in failed (${response.status}).`, {
      status: response.status,
      code: data?.error?.code || '',
      details: data?.error?.details || null,
    });
  }
  return data;
}

/**
 * A signed-in file (QR image, CSV report): fetched with the kitchen token and
 * returned as a Blob, since a plain link can't carry the token.
 */
export async function vendorDownload(path) {
  const response = await authFetch('vendor', buildUrl(path), {});
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error?.message || `Download failed (${response.status}).`, { status: response.status, path, code: data?.error?.code || '' });
  }
  return response.blob();
}

/* ------------------------------ normalisers ------------------------------ */

const titleCase = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const statusToTitle = {
  new: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const titleToStatus = {
  New: 'new',
  Accepted: 'accepted',
  Preparing: 'preparing',
  Ready: 'ready',
  Completed: 'completed',
  Cancelled: 'cancelled',
};

const PAYMENT_METHOD_LABELS = {
  mobile_money: 'Mobile Money',
  momo: 'Mobile Money',
  card: 'Cards',
  ekash: 'eKash',
  wallet: 'Wallet',
};

const paymentStatusLabel = (value) => {
  const code = String(value ?? '').toLowerCase();
  if (code === 'paid' || code === 'successful') return 'Paid';
  if (code === 'refunded') return 'Refunded';
  if (code === 'failed') return 'Failed';
  return 'Pending';
};

const formatPrepTime = (minutes) => {
  const value = Number(minutes);
  return Number.isFinite(value) && value > 0 ? `${value} min` : '';
};

const prepTimeToMinutes = (value) => {
  const matches = String(value ?? '').match(/\d+/g);
  if (!matches) return 0;
  return Number(matches[matches.length - 1]);
};

export function mapVendorAccount(raw = {}) {
  return {
    id: raw.id,
    name: raw.name || 'Your Kitchen',
    type: raw.vendor_type_label || vendorTypeLabel(raw.vendor_type),
    typeCode: toVendorTypeCode(raw.vendor_type),
    // 'food' (a kitchen) or 'grocery' (a shop): grocery shops sell through their store.
    service: raw.service === 'grocery' ? 'grocery' : 'food',
    // Ordering rules of the kitchen type (raw API shape; see orderingRulesFor).
    ordering: raw.ordering || null,
    // A type change the vendor asked for, waiting for an admin (null when none).
    typeRequest: raw.vendor_type_request
      ? {
          code: raw.vendor_type_request.vendor_type,
          label: raw.vendor_type_request.vendor_type_label || vendorTypeLabel(raw.vendor_type_request.vendor_type),
          reason: raw.vendor_type_request.reason || '',
          requestedAt: raw.vendor_type_request.requested_at || null,
        }
      : null,
    ownerName: raw.owner_name || '',
    phone: raw.phone || '',
    email: raw.email || '',
    location: raw.location?.neighborhood || raw.location?.address || 'Kigali',
    address: raw.location?.address || '',
    neighborhood: raw.location?.neighborhood || '',
    description: raw.description || '',
    avatar: raw.profile_image_url || raw.banner_image_url || '',
    cover: raw.banner_image_url || '',
    rating: Number(raw.rating ?? 0),
    reviewsCount: 0,
    isOpen: raw.is_open !== false,
    // Open AND location shared recently: what customers actually see.
    isLive: raw.is_live ?? raw.is_open !== false,
    liveLocation: {
      lat: raw.location?.latitude ?? null,
      lng: raw.location?.longitude ?? null,
      updatedAt: raw.location?.updated_at ?? null,
      accuracyM: raw.location?.accuracy_m ?? null,
    },
    operatingHours: (raw.operating_hours || [])
      .filter((entry) => !entry.is_closed)
      .map((entry) => `${titleCase(entry.day)} ${entry.open_time}-${entry.close_time}`)
      .join(', '),
    operatingHoursRaw: raw.operating_hours || [],
    deliveryFee: 0,
    minimumOrder: 0,
    foodCategories: raw.food_categories || [],
    foodCategoryIds: raw.food_category_ids || [],
    verificationStatus: titleCase(raw.verification_status || 'pending'),
    paymentInformation: raw.payment_information || {},
    commissionRate: Number(raw.commission_percent ?? 0) / 100,
    joinedAt: raw.created_at || null,
    availableBalance: Number(raw.available_balance_rwf ?? 0),
    totalSales: Number(raw.total_sales_rwf ?? 0),
  };
}

export function mapMenuItem(raw = {}) {
  const optionsByGroup = new Map();
  for (const option of raw.options || []) {
    const group = option.group_name || 'Options';
    if (!optionsByGroup.has(group)) optionsByGroup.set(group, []);
    const extra = Number(option.additional_price_rwf ?? 0);
    optionsByGroup
      .get(group)
      .push(extra > 0 ? `${option.name} +${extra.toLocaleString()} RWF` : option.name);
  }

  return {
    id: raw.id,
    name: raw.name,
    category: raw.category?.name || 'Menu',
    categoryId: raw.category?.id || null,
    price: Number(raw.price_rwf ?? 0),
    prepTime: formatPrepTime(raw.preparation_time_minutes),
    description: raw.description || '',
    image: raw.image_url || '',
    isAvailable: raw.is_available !== false,
    isPreorder: Boolean(raw.is_preorder),
    preorderCutoff: raw.preorder_cutoff || '',
    // Set by the system from customer activity (read-only here).
    popular: Boolean(raw.is_popular),
    bestSeller: Boolean(raw.is_kitchen_best_seller),
    departmentId: raw.department_id || '',
    preparationNotes: raw.preparation_notes || '',
    recipe: raw.recipe || [],
    options: [...optionsByGroup.entries()].map(([name, choices]) => ({ name, choices })),
  };
}

export function mapOrder(raw = {}) {
  const status = statusToTitle[raw.status] || titleCase(raw.status);
  const delivery = raw.delivery_location || {};
  return {
    id: raw.order_number || raw.id,
    backendId: raw.id,
    orderNumber: raw.order_number || '',
    status,
    createdAt: raw.created_at,
    // 'pickup': the customer collects it here; the vendor confirms with their code.
    isPickup: raw.fulfillment === 'pickup',
    // 'vendor_delivery': too far for delivery workers, so the kitchen brings it
    // (nationwide kitchens) and confirms with the customer's code too.
    kitchenDelivers: raw.fulfillment === 'vendor_delivery',
    usesCode: raw.fulfillment === 'pickup' || raw.fulfillment === 'vendor_delivery',
    distanceKm: raw.delivery_distance_km ?? null,
    canConfirmPickup: Boolean(raw.can_confirm_pickup),
    pickupAttemptsLeft: raw.pickup_attempts_left ?? null,
    collectedAt: raw.collected_at || null,
    customer: {
      name: raw.customer?.name || 'Customer',
      phone: raw.customer?.phone_number || '',
      address:
        raw.fulfillment === 'pickup'
          ? 'Collects at your kitchen'
          : delivery.address || delivery.neighborhood || '',
      note: delivery.note || '',
    },
    items: (raw.items || []).map((item) => ({
      name: item.name,
      price: Number(item.price_rwf ?? 0),
      quantity: Number(item.quantity ?? 1),
      options: (item.options || []).map((option) => option.name).join(', '),
    })),
    subtotal: Number(raw.subtotal_rwf ?? 0),
    deliveryFee: Number(raw.delivery_fee_rwf ?? 0),
    total: Number(raw.total_amount_rwf ?? raw.total_rwf ?? 0),
    // Missing for staff who may not see the kitchen's money: the screen then hides them.
    commissionPercent: raw.commission_percent == null ? null : Number(raw.commission_percent),
    commission: raw.commission_rwf == null ? null : Number(raw.commission_rwf),
    payout: raw.vendor_payout_rwf == null ? null : Number(raw.vendor_payout_rwf),
    riderPayout: Number(raw.rider_payout_rwf ?? 0),
    settlementStatus: raw.settlement_status || 'unpaid',
    orderType: raw.order_type_label || titleCase(raw.order_type) || 'Immediate',
    orderTypeCode: raw.order_type || 'immediate',
    scheduledFor: raw.scheduled_for || null,
    specialText: raw.special_text || '',
    // Big-event orders: guests, plate, service (null for other orders).
    event: raw.event || null,
    // Big events: deposit paid; `balance_unpaid` blocks handing the food over.
    deposit: raw.deposit || null,
    paymentStatus: paymentStatusLabel(raw.payment_status),
    paymentMethod:
      PAYMENT_METHOD_LABELS[raw.payment_method] || raw.payment_method || 'Payment',
    notes: raw.cancel_reason || delivery.note || '',
    eta: raw.eta_minutes ? `${raw.eta_minutes} min` : '—',
    prepMinutes: raw.prep_minutes ?? null,
    // A department's part of the order (a baker sees the cake): no prices or totals.
    departmentOnly: raw.department_only === true,
    // Whether this person may enter the customer's code (owner: always).
    canHandOver: raw.can_hand_over !== false,
    // A scheduled order can be marked ready from this time (null = now / n/a).
    readyAvailableAt: raw.ready_available_at || null,
    // From the server: what the kitchen can do right now (null = not sent).
    allowedFromServer: Array.isArray(raw.allowed_next_statuses),
    allowedNextStatuses: (raw.allowed_next_statuses || []).map(
      (value) => statusToTitle[value] || value,
    ),
  };
}

export function mapSpecial(raw = {}) {
  if (!raw || (!raw.text && !raw.delivery_at)) return null;
  return {
    text: raw.text || '',
    cutoffAt: raw.cutoff_at || '',
    deliveryAt: raw.delivery_at || '',
    isActive: Boolean(raw.is_active),
    isOrderable: Boolean(raw.is_orderable),
  };
}

export function mapStats(raw = {}) {
  const commissionRate = Number(raw.commission_percent ?? 0) / 100;
  return {
    todayOrdersCount: Number(raw.today_orders ?? 0),
    pendingOrders: Number(raw.new_orders ?? raw.pending_orders ?? 0),
    preparingOrders: Number(raw.preparing_orders ?? 0),
    readyOrders: Number(raw.ready_orders ?? 0),
    completedOrders: Number(raw.completed_orders_total ?? raw.completed_orders ?? 0),
    cancelledOrders: Number(raw.cancelled_orders ?? 0),
    todaySales: Number(raw.today_sales_rwf ?? 0),
    totalSales: Number(raw.total_sales_rwf ?? 0),
    commission: Math.round(Number(raw.total_sales_rwf ?? 0) * commissionRate),
    netEarned: Number(raw.net_earned_rwf ?? 0),
    availableBalance: Number(raw.available_balance_rwf ?? 0),
    pendingBalance: Number(raw.pending_balance_rwf ?? 0),
    withdrawn: Number(raw.withdrawn_rwf ?? 0),
    commissionRate,
  };
}

export function mapWallet(raw = {}) {
  return {
    withdrawn: Number(raw.withdrawn_rwf ?? 0),
    // Taken from the balance to pay this business's hosts.
    paidToHosts: Number(raw.paid_to_hosts_rwf ?? 0),
    baseSales: Math.max(0, Number(raw.total_sales_rwf ?? 0) - Number(raw.withdrawn_rwf ?? 0)),
    // The number the kitchen registered with, suggested for mobile money payouts.
    payoutPhone: raw.payout_phone || '',
    payoutName: raw.payout_name || '',
    withdrawalHistory: (raw.withdrawals || []).map((entry) => ({
      id: entry.id,
      reference: entry.reference || entry.id,
      amount: Number(entry.amount_rwf ?? 0),
      method: entry.method_label || entry.method,
      // Where it was sent: the MoMo number, or "<bank> · <account>".
      destination: entry.bank_name
        ? `${entry.bank_name} · ${entry.account_number || ''}`
        : entry.account_number || '',
      date: entry.created_at,
      status: titleCase(entry.status),
    })),
  };
}

/* -------------------------------- endpoints ------------------------------- */

export const vendorApi = {
  sendLoginOtp: (phone) =>
    vendorRequest('/vendor/auth/send-otp', { method: 'POST', body: { phone } }),
  verifyLoginOtp: (phone, code) =>
    vendorRequest('/vendor/auth/verify-otp', {
      method: 'POST',
      body: { phone, code },
    }),
  register: (formData) =>
    vendorRequest('/vendor/auth/register', { method: 'POST', form: formData }),
  me: () => vendorRequest('/vendor/auth/me'),
  // Trusted devices: where this account is signed in; sign one or all others out.
  devices: () => vendorRequest('/vendor/auth/sessions'),
  revokeDevice: (id) => vendorRequest(`/vendor/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  revokeOtherDevices: () => vendorRequest('/vendor/auth/sessions/revoke-others', { method: 'POST', body: {} }),

  dashboard: () => vendorRequest('/vendor/dashboard'),
  notifications: ({ limit = 50, unread = false } = {}) =>
    vendorRequest(`/vendor/notifications?limit=${limit}${unread ? '&unread=true' : ''}`),
  markNotificationRead: (id) =>
    vendorRequest(`/vendor/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => vendorRequest('/vendor/notifications/read-all', { method: 'POST' }),
  support: {
    list: () => vendorRequest('/vendor/support'),
    unreadCount: () => vendorRequest('/vendor/support/unread-count'),
    create: (payload) => vendorRequest('/vendor/support', { method: 'POST', body: payload }),
    get: (id) => vendorRequest(`/vendor/support/${encodeURIComponent(id)}`),
    reply: (id, message) =>
      vendorRequest(`/vendor/support/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { message } }),
  },
  // Chats with customers (one conversation per customer).
  chats: {
    list: () => vendorRequest('/vendor/chats'),
    unreadCount: () => vendorRequest('/vendor/chats/unread-count'),
    get: (id, params = {}) => {
      const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
      return vendorRequest(`/vendor/chats/${encodeURIComponent(id)}${query ? `?${query}` : ''}`);
    },
    send: (id, body) =>
      vendorRequest(`/vendor/chats/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { body } }),
    markRead: (id) => vendorRequest(`/vendor/chats/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  },
  updateProfile: (payload) =>
    vendorRequest('/vendor/profile', { method: 'PATCH', body: payload }),
  // Ask an admin to change the kitchen's vendor type, or withdraw the request.
  requestTypeChange: (payload) =>
    vendorRequest('/vendor/profile/type-request', { method: 'POST', body: payload }),
  cancelTypeChange: () => vendorRequest('/vendor/profile/type-request', { method: 'DELETE' }),
  // The kitchen type's ordering rules with today's bookings; the kitchen may
  // change its daily order limit / minimum order (null = type default).
  ordering: async () => (await vendorRequest('/vendor/ordering'))?.ordering,
  saveOrdering: async (payload) =>
    (await vendorRequest('/vendor/ordering', { method: 'PUT', body: payload }))?.ordering,
  // Changes KitchenLink proposes (vendor type, nationwide events): nothing
  // changes until the kitchen accepts. { pending: [...], history: [...] }.
  consentRequests: (kind) => vendorRequest(`/vendor/consent-requests${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`),
  acceptConsentRequest: (id, note = '') =>
    vendorRequest(`/vendor/consent-requests/${encodeURIComponent(id)}/accept`, { method: 'POST', body: { note } }),
  rejectConsentRequest: (id, note = '') =>
    vendorRequest(`/vendor/consent-requests/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { note } }),
  // The kitchen stops taking nationwide orders (orders already placed are kept).
  withdrawNationwide: async (note = '') =>
    (await vendorRequest('/vendor/nationwide/withdraw', { method: 'POST', body: { note } }))?.nationwide,
  // Nationwide events: status (with the kitchen's consent), platform delivery range and the kitchen's travel fee.
  nationwide: async () => (await vendorRequest('/vendor/nationwide'))?.nationwide,
  saveNationwide: async (payload) =>
    (await vendorRequest('/vendor/nationwide', { method: 'PUT', body: payload }))?.nationwide,
  // Big-event delivery coverage: where the kitchen delivers (never the price).
  coverage: {
    get: () => vendorRequest('/vendor/delivery-coverage'),
    save: (payload) => vendorRequest('/vendor/delivery-coverage', { method: 'PUT', body: payload }),
    check: ({ lat, lng }) =>
      vendorRequest(`/vendor/delivery-coverage/check?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`),
  },
  // Special delivery requests: review, chat and formal quotations.
  specialDeliveries: {
    list: (params = {}) => {
      const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
      return vendorRequest(`/vendor/special-deliveries${query ? `?${query}` : ''}`);
    },
    get: (id) => vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}`),
    acceptNegotiation: (id, message = '') =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/accept-negotiation`, { method: 'POST', body: { message } }),
    requestInformation: (id, message) =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/request-information`, { method: 'POST', body: { message } }),
    decline: (id, reason) =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/decline`, { method: 'POST', body: { reason } }),
    submitQuotation: (id, payload) =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/quotations`, { method: 'POST', body: payload }),
    withdrawQuotation: (id, quotationId, reason = '') =>
      vendorRequest(
        `/vendor/special-deliveries/${encodeURIComponent(id)}/quotations/${encodeURIComponent(quotationId)}/withdraw`,
        { method: 'POST', body: { reason } },
      ),
    dispute: (id, reason) =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/dispute`, { method: 'POST', body: { reason } }),
    messages: (id, params = {}) => {
      const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
      return vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/messages${query ? `?${query}` : ''}`);
    },
    send: (id, body) =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { body } }),
    shareLocation: (id, { latitude, longitude, label = '' }) =>
      vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        body: { kind: 'location', latitude, longitude, label },
      }),
    sendImage: (id, file, caption = '') => {
      const form = new FormData();
      form.append('image', file);
      if (caption) form.append('caption', caption);
      return vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/attachments`, { method: 'POST', form });
    },
    markRead: (id) => vendorRequest(`/vendor/special-deliveries/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  },
  // Big events: the kitchen's offer (guest ranges, plate, service, delivery) and form options.
  eventPackage: () => vendorRequest('/vendor/event-package'),
  saveEventPackage: (payload) => vendorRequest('/vendor/event-package', { method: 'PUT', body: payload }),
  // Open (with live GPS position) / close the store, or refresh the position.
  setAvailability: (payload) =>
    vendorRequest('/vendor/availability', { method: 'PATCH', body: payload }),

  special: async () => mapSpecial((await vendorRequest('/vendor/special'))?.special),
  saveSpecial: async (payload) =>
    mapSpecial((await vendorRequest('/vendor/special', { method: 'PUT', body: payload }))?.special),
  clearSpecial: async () =>
    mapSpecial((await vendorRequest('/vendor/special', { method: 'DELETE' }))?.special),

  // "Offer Days": deals announced for a chosen future day.
  offers: async () => (await vendorRequest('/vendor/offers'))?.offers ?? [],
  createOffer: async ({ title, details, offerDate }) =>
    (await vendorRequest('/vendor/offers', {
      method: 'POST',
      body: { title, details, offer_date: offerDate },
    }))?.offer,
  cancelOffer: (offerId) =>
    vendorRequest(`/vendor/offers/${encodeURIComponent(offerId)}`, { method: 'DELETE' }),

  // Public discovery categories (no auth) so it works during registration too.
  menuCategories: () => vendorRequest('/home/categories'),
  // A kitchen adds a food category (an existing one with that name is reused).
  createCategory: async (name) =>
    (await vendorRequest('/vendor/menu/categories', { method: 'POST', body: { name } }))?.category,
  listMenu: (params = {}) =>
    vendorRequest(`/vendor/menu?limit=${params.limit ?? 100}`),
  createMenuItem: (payload) =>
    vendorRequest('/vendor/menu', { method: 'POST', form: toMenuItemForm(payload) }),
  updateMenuItem: (id, payload) =>
    vendorRequest(`/vendor/menu/${encodeURIComponent(id)}`, {
      method: 'PUT',
      form: toMenuItemForm(payload),
    }),
  deleteMenuItem: (id, hard = true) =>
    vendorRequest(`/vendor/menu/${encodeURIComponent(id)}?hard=${hard}`, {
      method: 'DELETE',
    }),
  setMenuAvailability: (id, isAvailable) =>
    vendorRequest(`/vendor/menu/${encodeURIComponent(id)}/availability`, {
      method: 'PATCH',
      body: { is_available: isAvailable },
    }),

  listOrders: (params = {}) =>
    vendorRequest(`/vendor/orders?limit=${params.limit ?? 50}`),
  updateOrderStatus: (orderId, status) =>
    vendorRequest(`/vendor/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: { status },
    }),
  // Pickup orders: the customer collected it (vendor enters their code).
  confirmPickup: (orderId, pickupCode) =>
    vendorRequest(`/vendor/orders/${encodeURIComponent(orderId)}/collect`, {
      method: 'POST',
      body: { pickup_code: pickupCode },
    }),

  wallet: () => vendorRequest('/vendor/wallet'),
  requestWithdrawal: (payload) =>
    vendorRequest('/vendor/wallet/withdrawals', { method: 'POST', body: payload }),
  hostCandidates: (search = '') =>
    vendorRequest(`/vendor/host/candidates?search=${encodeURIComponent(search)}`),
  hostPartnerships: () => vendorRequest('/vendor/host/partners'),
  inviteHost: (hostId, body) =>
    vendorRequest(`/vendor/host/partners/${encodeURIComponent(hostId)}/invite`, { method: 'POST', body }),
  acceptHostPartnership: (partnershipId) =>
    vendorRequest(`/vendor/host/partners/${encodeURIComponent(partnershipId)}/accept`, { method: 'POST', body: {} }),
  declineHostPartnership: (partnershipId) =>
    vendorRequest(`/vendor/host/partners/${encodeURIComponent(partnershipId)}/decline`, { method: 'POST', body: {} }),
  hostEarnings: () => vendorRequest('/vendor/host/earnings'),
  hostEvents: () => vendorRequest('/vendor/host/events'),
  hostEventAction: (eventId, action, body = {}) =>
    vendorRequest(`/vendor/host/events/${encodeURIComponent(eventId)}/${encodeURIComponent(action)}`, { method: 'POST', body }),
};

/* --------------------------- menu payload helpers ------------------------- */

/** Convert a `data:image/...;base64,...` string into a File for multipart upload. */
function dataUriToBlob(dataUri) {
  const [header, base64] = dataUri.split(',');
  const mime = header.match(/data:(.*?);/)?.[1] || 'application/octet-stream';
  const extension = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }[mime] || 'png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], `dish-image.${extension}`, { type: mime });
}

/**
 * Send menu create/update as multipart/form-data so the image travels as a
 * real file part (Multer, 5 MB limit) instead of base64 inside a JSON body
 * (which is capped at 1 MB and broke any image larger than ~750 KB).
 */
export function toMenuItemForm(payload = {}) {
  const form = new FormData();
  const {
    image_base64: imageBase64,
    image_url: imageUrl,
    image_clear: imageClear,
    options,
    category_id: categoryId,
    ...fields
  } = payload;

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    form.append(key, String(value));
  }

  if (categoryId !== undefined && categoryId !== null) {
    form.append('category_id', String(categoryId));
  }
  form.append('options', JSON.stringify(options || []));

  if (imageBase64) {
    form.append('image', dataUriToBlob(imageBase64));
  } else if (imageUrl) {
    form.append('image_url', imageUrl);
  }
  if (imageClear) form.append('image_clear', 'true');

  return form;
}

/** Convert the dashboard form model into the backend menu payload. */
export function buildMenuItemPayload(data = {}, categoriesByName = {}) {
  const payload = {
    name: data.name,
    price_rwf: Number(data.price),
    preparation_time_minutes: prepTimeToMinutes(data.prepTime),
    description: data.description || '',
    is_available: data.isAvailable !== false,
    is_preorder: Boolean(data.isPreorder),
    preorder_cutoff: data.isPreorder ? data.preorderCutoff || '' : '',
  };
  // '' = the whole kitchen; left out when the form didn't offer departments.
  if (data.departmentId !== undefined) payload.department_id = data.departmentId;
  if (data.preparationNotes !== undefined) payload.preparation_notes = data.preparationNotes;

  const categoryId = data.categoryId || categoriesByName[data.category];
  payload.category_id = categoryId || null;

  if (typeof data.image === 'string' && data.image.startsWith('data:')) {
    payload.image_base64 = data.image;
  } else if (data.image) {
    payload.image_url = data.image;
  } else if (data.clearImage) {
    // Editing an item that had an image and the vendor removed it.
    payload.image_clear = true;
  }

  payload.options = (data.options || []).flatMap((group) => {
    const groupName = String(group.name || 'Options').trim();
    return (group.choices || []).map((choice) => {
      const text = String(choice).trim();
      const match = text.match(/^(.*?)(?:\s*\+\s*([\d,]+)\s*RWF)?$/i);
      return {
        group_name: groupName || 'Options',
        name: (match?.[1] || text).trim() || groupName,
        additional_price_rwf: match?.[2] ? Number(match[2].replace(/,/g, '')) : 0,
      };
    });
  });

  return payload;
}

export { titleToStatus, statusToTitle, paymentStatusLabel };
