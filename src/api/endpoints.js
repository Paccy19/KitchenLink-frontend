/**
 * Home / discovery API service layer.
 *
 * Each function performs one backend call and resolves with the RAW JSON
 * contract (see `types.js`). Normalisation into view-models happens in the
 * React Query hooks so the service layer stays framework agnostic.
 *
 * @module api/endpoints
 */

import { apiJson, apiRequest, apiRequestWithToken } from './client';

/**
 * GET /home/feed?lat={lat}&lng={lng}
 * Combined home screen payload: categories + featured/nearby kitchens +
 * popular dishes for the given coordinates.
 *
 * @param {{lat:number|string, lng:number|string, label?:string}} location
 * @returns {Promise<import('./types').RawHomeFeed>}
 */
export function fetchHomeFeed({ lat, lng, label, vendor_type } = {}) {
  return apiRequest('/home/feed', { lat, lng, label, vendor_type });
}

/** GET /geo/route — the road route, distance, time and steps between two points ({lat, lng}). */
export function fetchRoute({ from, to }) {
  return apiRequest('/geo/route', { from_lat: from.lat, from_lng: from.lng, to_lat: to.lat, to_lng: to.lng });
}

/** GET /banks — banks for withdrawals, each with its account-number length (min/max digits). */
export function fetchBanks() {
  return apiRequest('/banks');
}

/**
 * GET /vendors/types?service=food|grocery|all — the business types a seller
 * can register as (food kitchens or grocery shops), each with its `service`.
 */
export function fetchVendorTypes(service = 'food') {
  return apiRequest('/vendors/types', { service });
}

/** GET /home/services — Food, Groceries and Taxi, in order, with whether each is open. */
export function fetchHomeServices() {
  return apiRequest('/home/services');
}

/**
 * GET /home/hero-adverts?service=food|grocery|taxi|marketplace — the pictures
 * turning in that service's hero: { service, interval_seconds, is_default,
 * adverts: [{ id, title, text, image_url, link, is_default }] }.
 */
export function fetchHeroAdverts(service) {
  return apiRequest('/home/hero-adverts', { service });
}

/* Adverts anyone with an account pays for (3,000 RWF a week, the server's price):
 * ask, a super admin approves, then pay by mobile money; it runs for the weeks paid. */
export const advertsApi = {
  terms: () => apiRequest('/hero-adverts/terms'),
  mine: () => apiJson('GET', '/hero-adverts/mine'),
  submit: (body) => apiJson('POST', '/hero-adverts', body),
  withdraw: (id) => apiJson('DELETE', `/hero-adverts/${encodeURIComponent(id)}`),
  pay: (id, phone) => apiJson('POST', `/hero-adverts/${encodeURIComponent(id)}/pay`, { phone }),
  checkPayment: (id) => apiJson('POST', `/hero-adverts/${encodeURIComponent(id)}/payment/check`, {}),
};

/**
 * GET /home/categories
 * @returns {Promise<{categories: import('./types').RawCategory[]}>}
 */
export function fetchCategories() {
  return apiRequest('/home/categories');
}

/**
 * GET /home/vendors/nearby?lat&lng&radius&category_id&sort&page&limit
 *
 * @param {{
 *   lat:number|string, lng:number|string,
 *   radius?:number, category_id?:string,
 *   sort?:'distance'|'rating',
 *   page?:number, limit?:number
 * }} params
 * @returns {Promise<import('./types').RawNearbyVendors>}
 */
export function fetchNearbyVendors(params = {}) {
  return apiRequest('/home/vendors/nearby', params);
}

/**
 * GET /home/vendors/map?lat&lng&category_id — every kitchen whose store is
 * open, at any distance, for exploring on the map. With lat/lng each has
 * `distance_km` and they come nearest first.
 */
export function fetchMapVendors(params = {}) {
  return apiRequest('/home/vendors/map', params);
}

/** GET /vendors/offers?lat&lng — upcoming "Offer Days" from every kitchen, soonest first. */
export function fetchVendorOffers(params = {}) {
  return apiRequest('/vendors/offers', params);
}

/**
 * GET /home/vendors?lat&lng&category_id&sort&page&limit — every kitchen in
 * the system, near or far; with lat/lng the nearby ones (`is_nearby`) come first.
 */
export function fetchAllVendors(params = {}) {
  return apiRequest('/home/vendors', params);
}

/**
 * GET /vendors/categories — what customers browse kitchens by, with how many
 * kitchens each has (by main type or an active department). Empty ones are
 * left out. → { categories: [{ code, label, vendor_count }] }
 */
export function fetchVendorCategories() {
  return apiRequest('/vendors/categories');
}

/**
 * GET /home/dishes?page&limit&category&sort — every available dish from every
 * kitchen, one page at a time. sort: recommended | price_asc | price_desc |
 * rating | delivery_time. Each dish says whether its kitchen is open.
 */
export function fetchDishes(params = {}) {
  return apiRequest('/home/dishes', params);
}

/**
 * GET /home/search?q={query}&lat={lat}&lng={lng}
 *
 * @param {{q:string, lat:number|string, lng:number|string}} params
 * @returns {Promise<import('./types').RawSearchResults>}
 */
export function searchHome(params = {}) {
  return apiRequest('/home/search', params);
}

/**
 * GET /search?q&service&lat&lng — the whole site's search (the header) or one
 * service's (service: food | grocery | marketplace | taxi | services). Results
 * come grouped by service, each item with the page that opens it (`link`).
 * Signed-in customers also find Nearby services and rental cars.
 */
export function searchSite(params = {}) {
  return apiRequest('/search', params);
}

/**
 * GET /vendors/{vendor_id}
 *
 * @param {string} vendorId
 * @returns {Promise<import('./types').RawVendorDetail>}
 */
export function fetchVendorStorefront(vendorId) {
  return apiRequest(`/vendors/${encodeURIComponent(vendorId)}`);
}

/**
 * GET /vendors/specials?lat&lng
 * Active "Tomorrow's Special" announcements across nearby kitchens.
 *
 * @param {{lat:number|string, lng:number|string}} params
 * @returns {Promise<{specials: import('./types').RawVendorSpecialCard[]}>}
 */
export function fetchVendorSpecials(params = {}) {
  return apiRequest('/vendors/specials', params);
}

/**
 * GET /vendors/{vendor_id}/delivery-quote?lat&lng
 * Delivery fee priced by road distance from the kitchen to the drop-off.
 *
 * @param {string} vendorId
 * @param {{lat:number, lng:number}} coords
 * @returns {Promise<{delivery_fee_rwf:number, distance_km:number, duration_minutes:number|null, distance_source:'google'|'estimate'}>}
 */
export function fetchDeliveryQuote(vendorId, { lat, lng }) {
  return apiRequest(`/vendors/${encodeURIComponent(vendorId)}/delivery-quote`, { lat, lng });
}

/**
 * `identifier`: a phone number or an email address (the server decides which).
 * `registrationPhone`: optional phone of a new customer signing up with an email.
 */
export const sendOtp = (identifier, name, registrationPhone = '') =>
  apiJson('POST', '/auth/send-otp', {
    identifier,
    ...(name ? { name } : {}),
    ...(registrationPhone ? { phone_number: registrationPhone } : {}),
  });

export const verifyOtp = (identifier, code, name) =>
  apiJson('POST', '/auth/verify-otp', {
    identifier,
    code,
    ...(name ? { name } : {}),
  });

export const sendUnifiedLoginOtp = (identifier, role) =>
  apiJson('POST', '/auth/login/send-otp', {
    identifier,
    ...(role ? { role } : {}),
  });

export const verifyUnifiedLoginOtp = (identifier, code, role) =>
  apiJson('POST', '/auth/login/verify-otp', { identifier, code, role });

export const fetchIdentity = (token) => apiRequestWithToken('/identity/me', token);
export const fetchWorkspaces = (token) => apiRequestWithToken('/identity/workspaces', token);
export const switchWorkspace = (membershipId, token) =>
  apiJson('POST', `/identity/workspaces/${encodeURIComponent(membershipId)}/switch`, {}, {}, token);

/** Another restaurant or shop on the signed-in person's own phone (multipart, like /vendor/auth/register). */
export const addBusiness = (form, token) => apiJson('POST', '/identity/businesses', form, {}, token);

export const applyHost = (body) => apiJson('POST', '/host/apply', body);
export const fetchHost = () => apiRequest('/host/me');
export const fetchHostPartners = () => apiRequest('/host/partners');
/** GET /host/businesses?q= — kitchens, grocery shops and Marketplace shops to partner with. */
export const searchHostBusinesses = (q) => apiRequest('/host/businesses', { q });
export const requestHostPartner = (vendorId, body) =>
  apiJson('POST', `/host/partners/${encodeURIComponent(vendorId)}/request`, body);
export const acceptHostPartner = (partnershipId) =>
  apiJson('POST', `/host/partners/${encodeURIComponent(partnershipId)}/accept`, {});
export const declineHostPartner = (partnershipId) =>
  apiJson('POST', `/host/partners/${encodeURIComponent(partnershipId)}/decline`, {});
export const generateHostReferral = (body) =>
  apiJson('POST', '/host/referrals/generate', body);
export const fetchHostReferrals = () => apiRequest('/host/referrals');
export const fetchHostEvents = () => apiRequest('/host/events');
export const proposeHostEvent = (body) => apiJson('POST', '/host/events', body);
export const fetchHostEarnings = () => apiRequest('/host/earnings');
export const requestHostWithdrawal = (body) => apiJson('POST', '/host/withdrawals', body);
export const fetchHostWithdrawals = () => apiRequest('/host/withdrawals');

// A new phone / email only counts once its code is verified.
export const startPhoneChange = (phoneNumber) => apiJson('POST', '/auth/me/phone/send-code', { phone_number: phoneNumber });
export const confirmPhoneChange = (code) => apiJson('POST', '/auth/me/phone/verify', { code });
export const startEmailVerification = (email) => apiJson('POST', '/auth/me/email/send-code', email ? { email } : {});
export const confirmEmailVerification = (code) => apiJson('POST', '/auth/me/email/verify', { code });
/** "Delete my account": erases the signed-in customer's account (body.confirm must be "DELETE"). */
export const deleteMyAccount = (confirm) => apiJson('POST', '/auth/me/delete', { confirm });

/** The customer's delivery code, sent again to their verified email (never returned). */
export const resendDeliveryCode = (orderId) => apiJson('POST', `/orders/${encodeURIComponent(orderId)}/delivery-code/resend`, {});

/** A verified phone that also belongs to an admin: sign in as the customer instead. */
export const continueAsCustomer = (challengeToken) =>
  apiJson('POST', '/auth/continue-as-customer', { challenge_token: challengeToken });

export const fetchCurrentCustomer = () => apiJson('GET', '/auth/me');

/* Username (or phone) + password sign-in, My Neighbour accounts and the ways back in. */
/** A My Neighbour account: name, username, password, services (no phone). Returns a session + recovery_code (shown once). */
export const registerNeighbourAccount = ({ name, username, password, services }) =>
  apiJson('POST', '/auth/neighbour/register', { name, username, password, ...(services ? { services } : {}) });
export const passwordLogin = (identifier, password) => apiJson('POST', '/auth/password-login', { identifier, password });
/** "Forgot password": a code to the verified phone or email. */
export const sendPasswordResetCode = (identifier) => apiJson('POST', '/auth/password-reset/send-code', { identifier });
export const resetPassword = (identifier, code, newPassword) => apiJson('POST', '/auth/password-reset', { identifier, code, new_password: newPassword });
/** Lost phone: the recovery code restores the same account (a new code comes back). */
export const recoverAccount = (identifier, recoveryCode, newPassword) =>
  apiJson('POST', '/auth/recover', { identifier, recovery_code: recoveryCode, new_password: newPassword });
/** Sets or changes the signed-in customer's username and/or password. */
export const updateMyLogin = (body) => apiJson('PUT', '/auth/me/login', body);
export const newRecoveryCode = (password) => apiJson('POST', '/auth/me/recovery-code', { password });

/** Trusted devices: where the customer is signed in (GET /auth/sessions). */
export const fetchMyDevices = () => apiJson('GET', '/auth/sessions');
/** Signs one of the customer's devices out (DELETE /auth/sessions/:id). */
export const revokeMyDevice = (id) => apiJson('DELETE', `/auth/sessions/${encodeURIComponent(id)}`);
/** Signs out every other device (POST /auth/sessions/revoke-others). */
export const revokeMyOtherDevices = () => apiJson('POST', '/auth/sessions/revoke-others', {});

export const updateCurrentCustomerProfile = (payload) =>
  apiJson('PATCH', '/auth/me/profile', payload);

/** Records the signed-in customer's current GPS position on the server. */
export const reportCustomerLocation = ({ lat, lng, accuracyM }) =>
  apiJson('PUT', '/auth/me/location', {
    latitude: lat,
    longitude: lng,
    ...(accuracyM != null ? { accuracy_m: accuracyM } : {}),
  });

/** One basket: `service` 'food' (the default) or 'grocery'. `services` in the reply counts both. */
export const fetchCart = (service = 'food') => apiJson('GET', `/cart?service=${encodeURIComponent(service)}`);
export const addCartItem = (menuItemId, quantity = 1) =>
  apiJson('POST', '/cart', { menu_item_id: menuItemId, quantity });
/** A product from a kitchen's store, into the same cart as its dishes. */
/** `substitution` (groceries): 'similar' lets the shop replace it if it runs out, 'ask' asks the customer first, 'none' takes it off. */
export const addCartProduct = (productId, variantId, quantity = 1, substitution, customization) =>
  apiJson('POST', '/cart', { product_id: productId, ...(variantId ? { variant_id: variantId } : {}), quantity, ...(substitution ? { substitution } : {}), ...(customization && Object.keys(customization).length ? { customization } : {}) });
/** `menuItemId`: a dish's id, or a store product's cart line id (both work). */
export const updateCartItem = (menuItemId, quantity, substitution) =>
  apiJson('PATCH', `/cart/${encodeURIComponent(menuItemId)}`, { quantity, ...(substitution ? { substitution } : {}) });
/** GROCERIES: products of every grocery shop matching a search, cheapest per kg / litre / piece first. */
/** MARKETPLACE: products from every kitchen store, newest and featured first, or matching `q`. */
export const fetchMarketplaceProducts = (params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)).toString();
  return apiJson('GET', `/marketplace/products${q ? `?${q}` : ''}`);
};

/** MARKETPLACE catalogue: the global category tree (with product counts), and one category with its filters. */
export const fetchMarketCategories = () => apiJson('GET', '/marketplace/categories');
export const fetchMarketCategory = (idOrSlug) => apiJson('GET', `/marketplace/categories/${encodeURIComponent(idOrSlug)}`);

export const searchGroceryProducts = (params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)).toString();
  return apiJson('GET', `/grocery/products${q ? `?${q}` : ''}`);
};
/** A star rating (1–5) and comment for a delivered order: rates the kitchen or shop. */
export const reviewOrder = (orderId, body) => apiJson('POST', `/orders/${encodeURIComponent(orderId)}/review`, body);
/** Groceries: yes or no to the replacement a shop offered ("ask me first"). */
export const answerSubstitution = (orderId, itemId, accept) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}/substitution`, { accept });
export const removeCartItem = (menuItemId) =>
  apiJson('DELETE', `/cart/${encodeURIComponent(menuItemId)}`);
export const clearRemoteCart = (service = 'food') => apiJson('DELETE', `/cart?service=${encodeURIComponent(service)}`);
export const replaceRemoteCart = (items) => apiJson('PUT', '/cart', { items });

export const fetchWishlist = () => apiJson('GET', '/wishlist');
export const addWishlistItem = (menuItemId) =>
  apiJson('POST', '/wishlist', { menu_item_id: menuItemId });
export const removeWishlistItem = (menuItemId) =>
  apiJson('DELETE', `/wishlist/${encodeURIComponent(menuItemId)}`);
export const moveWishlistItemToCart = (menuItemId, quantity = 1) =>
  apiJson('POST', `/wishlist/${encodeURIComponent(menuItemId)}/move-to-cart`, { quantity });

export const fetchOrders = (params = {}) =>
  apiRequest('/orders', params);
export const fetchOrder = (orderId) =>
  apiJson('GET', `/orders/${encodeURIComponent(orderId)}`);
export const fetchOrderTracking = (orderId) =>
  apiJson('GET', `/orders/${encodeURIComponent(orderId)}/track`);
export const createOrder = (payload) => apiJson('POST', '/orders/checkout', payload);
// Big events: a kitchen's offer and price (guests, delivery or pick-up, venue), then the order.
export const fetchEventQuote = (payload) => apiJson('POST', '/orders/event-quote', payload);
export const createEventOrder = (payload) => apiJson('POST', '/orders/event-checkout', payload);
// Big events: pay the second half (due a day before the event).
export const payEventBalance = (orderId, payload = {}) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/pay-balance`, payload);
// The kitchen can't make a dish: { choice: 'remove' | 'cancel' } (what the order offers).
/** Fewer of a dish, or take it off (quantity 0): now, or the kitchen answers if it's being made. */
export const changeOrderItem = (orderId, itemId, quantity) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/changes`, { item_id: itemId, quantity });

export const respondToOrderIssue = (orderId, issueId, choice) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/issues/${encodeURIComponent(issueId)}/respond`, { choice });
export const cancelRemoteOrder = (orderId, reason = '') =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/cancel`, { reason });
export const payRemoteOrder = (orderId, payload = {}) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/pay`, payload);
// Mobile money: how the prompt the customer approves on their phone is going.
export const checkOrderPayment = (orderId) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/payment/check`);
export const fetchPaymentMethods = () => apiJson('GET', '/orders/payment-methods');
// A pickup order the customer now wants delivered: price it, then pay the fee and switch.
export const quoteSwitchToDelivery = (orderId, deliveryLocation) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/switch-to-delivery/quote`, { delivery_location: deliveryLocation });
export const switchOrderToDelivery = (orderId, payload) =>
  apiJson('POST', `/orders/${encodeURIComponent(orderId)}/switch-to-delivery`, payload);
export const fetchRefunds = () => apiJson('GET', '/orders/refunds');
export const changeRefundDestination = (orderId, phone) =>
  apiJson('PUT', `/orders/${encodeURIComponent(orderId)}/refund-destination`, { phone });

// Support conversations with the admin support team.
export const supportApi = {
  list: () => apiJson('GET', '/support'),
  unreadCount: () => apiJson('GET', '/support/unread-count'),
  create: (payload) => apiJson('POST', '/support', payload),
  get: (ticketId) => apiJson('GET', `/support/${encodeURIComponent(ticketId)}`),
  reply: (ticketId, message) =>
    apiJson('POST', `/support/${encodeURIComponent(ticketId)}/messages`, { message }),
};

// Customer–kitchen chat (one conversation per kitchen).
export const chatApi = {
  list: () => apiJson('GET', '/chats'),
  unreadCount: () => apiJson('GET', '/chats/unread-count'),
  openWithVendor: (vendorId) => apiJson('POST', `/chats/with/${encodeURIComponent(vendorId)}`),
  get: (id, params = {}) => apiRequest(`/chats/${encodeURIComponent(id)}`, params),
  send: (id, body) => apiJson('POST', `/chats/${encodeURIComponent(id)}/messages`, { body }),
  markRead: (id) => apiJson('POST', `/chats/${encodeURIComponent(id)}/read`),
};

/**
 * Special delivery negotiation (big events): when the automatic big-event
 * delivery fee can't be used, the customer asks the kitchen, they talk in a
 * dedicated chat and the kitchen sends formal quotations to accept or not.
 */
const sd = (id, rest = '') => `/special-deliveries/${encodeURIComponent(id)}${rest}`;
export const specialDeliveryApi = {
  list: (params = {}) => apiRequest('/special-deliveries', params),
  create: (payload) => apiJson('POST', '/special-deliveries', payload),
  get: (id) => apiRequest(sd(id)),
  cancel: (id, reason = '') => apiJson('POST', sd(id, '/cancel'), { reason }),
  provideInformation: (id, message) => apiJson('POST', sd(id, '/information'), { message }),
  acceptQuotation: (id, quotationId) => apiJson('POST', sd(id, `/quotations/${encodeURIComponent(quotationId)}/accept`), {}),
  requestRevision: (id, quotationId, note = '') =>
    apiJson('POST', sd(id, `/quotations/${encodeURIComponent(quotationId)}/request-revision`), { note }),
  rejectQuotation: (id, quotationId, note = '') =>
    apiJson('POST', sd(id, `/quotations/${encodeURIComponent(quotationId)}/reject`), { note }),
  dispute: (id, reason) => apiJson('POST', sd(id, '/dispute'), { reason }),
  messages: (id, params = {}) => apiRequest(sd(id, '/messages'), params),
  send: (id, body) => apiJson('POST', sd(id, '/messages'), { body }),
  shareLocation: (id, { latitude, longitude, label = '' }) =>
    apiJson('POST', sd(id, '/messages'), { kind: 'location', latitude, longitude, label }),
  sendImage: (id, file, caption = '') => {
    const form = new FormData();
    form.append('image', file);
    if (caption) form.append('caption', caption);
    return apiJson('POST', sd(id, '/attachments'), form);
  },
  markRead: (id) => apiJson('POST', sd(id, '/read'), {}),
};

export const fetchNotifications = (params = {}) =>
  apiRequest('/notifications', params);
export const markNotificationRead = (notificationId) =>
  apiJson('POST', `/notifications/${encodeURIComponent(notificationId)}/read`);
export const markAllNotificationsRead = () =>
  apiJson('POST', '/notifications/read-all');

/**
 * GET /geo/places/autocomplete?q&lat&lng — place suggestions (areas, streets,
 * landmarks) while a vendor types their kitchen's location.
 * @returns {Promise<{suggestions: Array<{id:string, name:string, secondary:string, kind:'area'|'street'|'place', lat?:number, lng?:number, bounds?:number[]|null}>}>}
 */
export function fetchPlaceSuggestions({ q, lat, lng } = {}) {
  return apiRequest('/geo/places/autocomplete', { q, lat, lng });
}

/**
 * GET /geo/places/details?id — a picked place: position, the box to frame
 * ([west, south, east, north]) and, for areas, the zone outline (GeoJSON).
 */
export function fetchPlaceDetails(id) {
  return apiRequest('/geo/places/details', { id });
}

/** GET /geo/places/reverse?lat&lng — the area and street at a point ({ area, street }). */
export function fetchPlaceAt({ lat, lng }) {
  return apiRequest('/geo/places/reverse', { lat, lng });
}

/**
 * GET /orders/{order_id}/live — the delivery worker's live position, the road
 * route to where they are heading (kitchen, then you) and the ETA.
 */
export function fetchOrderLive(orderId) {
  return apiRequest(`/orders/${encodeURIComponent(orderId)}/live`);
}
