/**
 * Admin Panel API service.
 *
 * Talks to the backend `/admin/*` endpoints with a dedicated admin token
 * (`ofk_admin_token`) so customer/vendor/driver sessions are never touched.
 *
 * @module api/adminApi
 */

import { ApiError, buildUrl } from './client';
import { notifyDataChanged } from './liveUpdates';
import { authFetch, clearToken, getToken, setToken } from './authSession';

export const ADMIN_TOKEN_KEY = 'ofk_admin_token';

// In memory only (api/authSession.js); the HttpOnly cookie renews it (12 h
// at most, and never after 30 idle minutes). ADMIN_TOKEN_KEY is where older
// versions kept it.
export const getAdminToken = () => getToken('admin');
export const setAdminToken = (token) => setToken('admin', token);
export const clearAdminToken = () => clearToken('admin');

/**
 * A private file (e.g. a vendor's verification document) fetched with the
 * admin's sign-in, as a temporary blob: URL the browser can show. Revoke it
 * with URL.revokeObjectURL when done.
 */
export async function adminFileUrl(path) {
  let response;
  try {
    response = await authFetch('admin', buildUrl(path), {});
  } catch (error) {
    throw new ApiError('Cannot reach the KitchenLink API.', { path, cause: error });
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error?.message || `Could not open the file (${response.status}).`, {
      status: response.status,
      path,
      code: data?.error?.code || '',
    });
  }
  return URL.createObjectURL(await response.blob());
}

export async function adminRequest(path, { method = 'GET', body } = {}) {
  const url = buildUrl(path);
  const headers = { Accept: 'application/json' };
  const token = getAdminToken();

  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await authFetch('admin', url, { method, headers, body: payload }, { token });
  } catch (error) {
    throw new ApiError('Cannot reach the KitchenLink API.', {
      path,
      cause: error,
    });
  }

  const data = await response.json().catch(() => null);
  if (response.status === 401) {
    clearAdminToken();
    window.dispatchEvent(new CustomEvent('ofk:admin-unauthorized', { detail: data?.error?.message }));
  }
  // A deactivated or removed team member is signed out straight away.
  if (response.status === 403 && ['ADMIN_DISABLED', 'INVITATION_PENDING'].includes(data?.error?.code)) {
    clearAdminToken();
    window.dispatchEvent(new CustomEvent('ofk:admin-unauthorized', { detail: data.error.message }));
  }
  if (!response.ok) {
    throw new ApiError(
      data?.error?.message || data?.message || `Request failed (${response.status}).`,
      { status: response.status, path, code: data?.error?.code || '', details: data?.error?.details || null },
    );
  }
  notifyDataChanged(method, path);
  return data;
}

const qs = (params = {}) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const adminApi = {
  login: (identifier, password) =>
    adminRequest('/admin/auth/login', { method: 'POST', body: { identifier, password } }),
  me: () => adminRequest('/admin/auth/me'),
  // Trusted devices: where this account is signed in; sign one or all others out.
  devices: () => adminRequest('/admin/auth/sessions'),
  revokeDevice: (id) => adminRequest(`/admin/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  revokeOtherDevices: () => adminRequest('/admin/auth/sessions/revoke-others', { method: 'POST', body: {} }),
  changePassword: (payload) =>
    adminRequest('/admin/auth/change-password', { method: 'POST', body: payload }),
  // SMS codes: second sign-in step, setup, and codes confirming money actions.
  // Stage 2 of the sign-in through the customer phone login (email + password).
  phoneLogin: (challengeToken, email, password) =>
    adminRequest('/admin/auth/phone-login', { method: 'POST', body: { challenge_token: challengeToken, email, password } }),
  verifyTwoFactor: (challengeToken, code) =>
    adminRequest('/admin/auth/verify-2fa', { method: 'POST', body: { challenge_token: challengeToken, code } }),
  startTwoFactor: (phone) => adminRequest('/admin/auth/2fa/start', { method: 'POST', body: { phone } }),
  enableTwoFactor: (phone, code) =>
    adminRequest('/admin/auth/2fa/enable', { method: 'POST', body: { phone, code } }),
  disableTwoFactor: (code) => adminRequest('/admin/auth/2fa/disable', { method: 'POST', body: { code } }),
  sendActionCode: (purpose) => adminRequest('/admin/auth/action-code', { method: 'POST', body: { purpose } }),

  // The owner's platform money (super admin only).
  ownerOverview: () => adminRequest('/admin/platform/owner'),
  ownerWithdraw: (body) => adminRequest('/admin/platform/owner/withdrawals', { method: 'POST', body }),
  ownerCompleteWithdrawal: (id, body) =>
    adminRequest(`/admin/platform/owner/withdrawals/${encodeURIComponent(id)}/complete`, { method: 'POST', body }),
  ownerCancelWithdrawal: (id, body) =>
    adminRequest(`/admin/platform/owner/withdrawals/${encodeURIComponent(id)}/cancel`, { method: 'POST', body }),
  ownerAddDestination: (body) => adminRequest('/admin/platform/owner/destinations', { method: 'POST', body }),
  ownerRemoveDestination: (id, body) =>
    adminRequest(`/admin/platform/owner/destinations/${encodeURIComponent(id)}/remove`, { method: 'POST', body }),
  ownerAdjustment: (body) => adminRequest('/admin/platform/owner/adjustments', { method: 'POST', body }),
  ownerReconciliation: (body) => adminRequest('/admin/platform/owner/reconciliations', { method: 'POST', body }),
  ownerSavePayoutSettings: (body) =>
    adminRequest('/admin/platform/owner/payout-settings', { method: 'PUT', body }),

  dashboard: () => adminRequest('/admin/dashboard/overview'),

  // The platform's money books (finance role).
  platformWallet: (params) => adminRequest(`/admin/platform/wallet${qs(params)}`),
  platformTransactions: (params) => adminRequest(`/admin/platform/transactions${qs(params)}`),

  listNotifications: (params) => adminRequest(`/admin/notifications${qs(params)}`),
  markNotificationRead: (id) =>
    adminRequest(`/admin/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    adminRequest('/admin/notifications/read-all', { method: 'POST' }),

  listUsers: (params) => adminRequest(`/admin/users${qs(params)}`),
  getUser: (id, params) => adminRequest(`/admin/users/${encodeURIComponent(id)}${qs(params)}`),
  // Erases a customer's personal data on request (cannot be undone).
  eraseCustomer: (id) =>
    adminRequest(`/admin/users/${encodeURIComponent(id)}/erase`, { method: 'POST', body: { confirm: 'ERASE' } }),
  setUserStatus: (id, body) =>
    adminRequest(`/admin/users/${encodeURIComponent(id)}/status`, { method: 'PATCH', body }),

  // Customer–kitchen chats, read only.
  listChats: (params) => adminRequest(`/admin/chats${qs(params)}`),
  getChat: (id, params) => adminRequest(`/admin/chats/${encodeURIComponent(id)}${qs(params)}`),
  // My Neighbour reports: only the reported message, never the whole chat.
  neighbourReports: (params) => adminRequest(`/admin/neighbour/reports${qs(params)}`),
  resolveNeighbourReport: (id, body) => adminRequest(`/admin/neighbour/reports/${encodeURIComponent(id)}/resolve`, { method: 'POST', body }),
  liftNeighbourRestriction: (id) => adminRequest(`/admin/neighbour/reports/${encodeURIComponent(id)}/lift-restriction`, { method: 'POST', body: {} }),
  // My Neighbour nearby services: bookings, and provider payouts (sent with a reference).
  serviceBookings: (params) => adminRequest(`/admin/neighbour/service-bookings${qs(params)}`),
  // Nearby service menus: the catalogue (categories, default services, switches) and custom services.
  serviceCatalog: () => adminRequest('/admin/neighbour/service-catalog'),
  createServiceCategory: (body) => adminRequest('/admin/neighbour/service-categories', { method: 'POST', body }),
  updateServiceCategory: (key, body) => adminRequest(`/admin/neighbour/service-categories/${encodeURIComponent(key)}`, { method: 'PUT', body }),
  createServiceTemplate: (body) => adminRequest('/admin/neighbour/service-templates', { method: 'POST', body }),
  updateServiceTemplate: (id, body) => adminRequest(`/admin/neighbour/service-templates/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  updateServiceSettings: (body) => adminRequest('/admin/neighbour/service-settings', { method: 'PUT', body }),
  customServices: (params) => adminRequest(`/admin/neighbour/custom-services${qs(params)}`),
  reviewCustomService: (id, body) => adminRequest(`/admin/neighbour/custom-services/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
  // Car rental (CAR_RENTAL.md): vehicles to review, pause or activate; disputed charges settled here.
  rentalVehicles: (params) => adminRequest(`/admin/neighbour/rentals/vehicles${qs(params)}`),
  reviewRentalVehicle: (id, body) => adminRequest(`/admin/neighbour/rentals/vehicles/${encodeURIComponent(id)}/review`, { method: 'POST', body }),
  resolveRentalCharges: (id, body) => adminRequest(`/admin/neighbour/rentals/bookings/${encodeURIComponent(id)}/resolve`, { method: 'POST', body }),
  servicePayouts: (params) => adminRequest(`/admin/neighbour/service-payouts${qs(params)}`),
  completeServicePayout: (id, reference) => adminRequest(`/admin/neighbour/service-payouts/${encodeURIComponent(id)}/complete`, { method: 'POST', body: { reference } }),
  failServicePayout: (id, reason) => adminRequest(`/admin/neighbour/service-payouts/${encodeURIComponent(id)}/fail`, { method: 'POST', body: { reason } }),

  listVendors: (params) => adminRequest(`/admin/vendors${qs(params)}`),
  listHosts: (params) => adminRequest(`/admin/hosts${qs(params)}`),
  setHostStatus: (id, body) =>
    adminRequest(`/admin/hosts/${encodeURIComponent(id)}/status`, { method: 'POST', body }),
  listHostEvents: (params) => adminRequest(`/admin/hosts/events${qs(params)}`),
  verifyHostEvent: (id, body) =>
    adminRequest(`/admin/hosts/events/${encodeURIComponent(id)}/verify`, { method: 'POST', body }),
  listHostWithdrawals: (params) => adminRequest(`/admin/host-withdrawals${qs(params)}`),
  setHostWithdrawalStatus: (id, body) =>
    adminRequest(`/admin/host-withdrawals/${encodeURIComponent(id)}/status`, { method: 'POST', body }),
  // GROCERIES: products of every grocery shop; hide one (with a reason the shop sees) or show it again.
  groceryProducts: (params) => adminRequest(`/admin/grocery/products${qs(params)}`),
  setGroceryProductStatus: (id, body) => adminRequest(`/admin/grocery/products/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  vendorCounts: () => adminRequest('/admin/vendors/counts'),
  getVendor: (id) => adminRequest(`/admin/vendors/${encodeURIComponent(id)}`),
  reviewVendorDocuments: (id) =>
    adminRequest(`/admin/vendors/${encodeURIComponent(id)}/documents/review`, { method: 'POST' }),
  setVendorStatus: (id, body) =>
    adminRequest(`/admin/vendors/${encodeURIComponent(id)}/status`, { method: 'PATCH', body }),
  // { decision: 'approve' | 'reject' } for the vendor's own type request (a type is never set directly).
  setVendorType: (id, body) =>
    adminRequest(`/admin/vendors/${encodeURIComponent(id)}/type`, { method: 'PATCH', body }),
  // Changes that need the kitchen's consent: { kind: 'vendor_type' | 'nationwide',
  // proposed_value, reason?, expires_in_days? }. Nothing changes until the kitchen accepts.
  proposeVendorChange: (id, body) =>
    adminRequest(`/admin/vendors/${encodeURIComponent(id)}/consent-requests`, { method: 'POST', body }),
  vendorConsentRequests: (id) => adminRequest(`/admin/vendors/${encodeURIComponent(id)}/consent-requests`),
  // Every request ({ status, kind, vendor_id, page, limit }) and the kitchens whose nationwide consent needs review.
  consentRequests: (params) => adminRequest(`/admin/consent-requests${qs(params)}`),
  withdrawConsentRequest: (requestId, note = '') =>
    adminRequest(`/admin/consent-requests/${encodeURIComponent(requestId)}/withdraw`, { method: 'POST', body: { note } }),

  listDrivers: (params) => adminRequest(`/admin/drivers${qs(params)}`),
  driverCounts: () => adminRequest('/admin/drivers/counts'),
  getDriver: (id) => adminRequest(`/admin/drivers/${encodeURIComponent(id)}`),
  setDriverStatus: (id, body) =>
    adminRequest(`/admin/drivers/${encodeURIComponent(id)}/status`, { method: 'PATCH', body }),
  liveDeliveries: (params) => adminRequest(`/admin/deliveries/live${qs(params)}`),
  // One delivery's rider position, route and ETA.
  deliveryLive: (deliveryId) => adminRequest(`/admin/deliveries/${encodeURIComponent(deliveryId)}/live`),
  // Operations: live map, late pickups, rules in force.
  liveMap: () => adminRequest('/admin/operations/live-map'),
  latePickups: (params) => adminRequest(`/admin/operations/late-pickups${qs(params)}`),
  operationsRules: () => adminRequest('/admin/operations/rules'),
  // Dispatch and customer-pickup rules (notification radius, re-offer interval...).
  saveOperationsRules: (body) => adminRequest('/admin/operations/rules', { method: 'PUT', body }),
  // Delivery timing rules (warning / late charge / automatic reassign), in minutes.
  // Delivery fee by distance ranges.
  // Delivery Management → big-event delivery pricing (separate from the standard fee).
  bigEventDelivery: () => adminRequest('/admin/settings/big-event-delivery'),
  saveBigEventDelivery: (body) => adminRequest('/admin/settings/big-event-delivery', { method: 'PUT', body }),
  // Special delivery negotiations: requests, quotations, chats, disputes.
  specialDeliveries: (params) => adminRequest(`/admin/special-deliveries${qs(params)}`),
  specialDelivery: (id) => adminRequest(`/admin/special-deliveries/${encodeURIComponent(id)}`),
  resolveSpecialDeliveryDispute: (id, body) =>
    adminRequest(`/admin/special-deliveries/${encodeURIComponent(id)}/resolve-dispute`, { method: 'POST', body }),
  deliveryFees: () => adminRequest('/admin/settings/delivery-fees'),
  saveDeliveryFees: (body) => adminRequest('/admin/settings/delivery-fees', { method: 'PUT', body }),
  // Orders charged the standard delivery fee (distance, prices used, detour flags).
  deliveryFeeRecords: (params) => adminRequest(`/admin/settings/delivery-fees/records${qs(params)}`),
  // Banks for withdrawals and each bank's account-number length.
  // Admin approval on or off. Off: new shops, hosts and taxi drivers are approved at once.
  approvalSettings: () => adminRequest('/admin/settings/approvals'),
  saveApprovalSettings: (body) => adminRequest('/admin/settings/approvals', { method: 'PUT', body }),
  bankFormats: () => adminRequest('/admin/settings/banks'),
  saveBankFormats: (body) => adminRequest('/admin/settings/banks', { method: 'PUT', body }),
  deliveryTiming: () => adminRequest('/admin/operations/delivery-timing'),
  saveDeliveryTiming: (body) => adminRequest('/admin/operations/delivery-timing', { method: 'PUT', body }),

  listOrders: (params) => adminRequest(`/admin/orders${qs(params)}`),
  getOrder: (id) => adminRequest(`/admin/orders/${encodeURIComponent(id)}`),
  // This order's commission % (null = back to the commission rules), until the kitchen is paid.
  setOrderCommission: (id, body) =>
    adminRequest(`/admin/orders/${encodeURIComponent(id)}/commission`, { method: 'PUT', body }),
  // Delivery workers near the kitchen, for support to call before reassigning.
  nearbyDrivers: (id, params) => adminRequest(`/admin/orders/${encodeURIComponent(id)}/nearby-drivers${qs(params)}`),
  updateOrderStatus: (id, body) =>
    adminRequest(`/admin/orders/${encodeURIComponent(id)}/status`, { method: 'PATCH', body }),
  cancelOrder: (id, body) =>
    adminRequest(`/admin/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body }),
  reassignDriver: (id, body) =>
    adminRequest(`/admin/orders/${encodeURIComponent(id)}/reassign-driver`, {
      method: 'POST',
      body,
    }),

  listPayments: (params) => adminRequest(`/admin/payments${qs(params)}`),
  paymentSummary: (params) => adminRequest(`/admin/payments/summary${qs(params)}`),

  listCommissions: (params) => adminRequest(`/admin/commissions${qs(params)}`),
  createCommission: (body) => adminRequest('/admin/commissions', { method: 'POST', body }),
  updateCommission: (id, body) =>
    adminRequest(`/admin/commissions/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  deleteCommission: (id) =>
    adminRequest(`/admin/commissions/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listPayouts: (params) => adminRequest(`/admin/payouts${qs(params)}`),
  payoutBalances: (params) => adminRequest(`/admin/payouts/balances${qs(params)}`),
  payoutSummary: (params) => adminRequest(`/admin/payouts/summary${qs(params)}`),
  updatePayout: (id, body) =>
    adminRequest(`/admin/payouts/${encodeURIComponent(id)}`, { method: 'PATCH', body }),

  listRefunds: (params) => adminRequest(`/admin/refunds${qs(params)}`),
  updateRefund: (id, body) =>
    adminRequest(`/admin/refunds/${encodeURIComponent(id)}`, { method: 'PATCH', body }),

  listCategories: () => adminRequest('/admin/categories'),
  createCategory: (body) => adminRequest('/admin/categories', { method: 'POST', body }),
  updateCategory: (id, body) =>
    adminRequest(`/admin/categories/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  deleteCategory: (id, force = false) =>
    adminRequest(`/admin/categories/${encodeURIComponent(id)}${force ? '?force=true' : ''}`, {
      method: 'DELETE',
    }),
  reorderCategories: (items) =>
    adminRequest('/admin/categories/reorder', { method: 'PATCH', body: { items } }),

  // Marketplace catalogue: global categories, attributes, category templates and shops' requests.
  // Hero adverts (owner): the pictures turning in each service's hero.
  heroAdverts: (params) => adminRequest(`/admin/hero-adverts${qs(params)}`),
  createHeroAdvert: (body) => adminRequest('/admin/hero-adverts', { method: 'POST', body }),
  updateHeroAdvert: (id, body) => adminRequest(`/admin/hero-adverts/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  deleteHeroAdvert: (id) => adminRequest(`/admin/hero-adverts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // Adverts customers asked for (paid once approved).
  approveHeroAdvert: (id) => adminRequest(`/admin/hero-adverts/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} }),
  rejectHeroAdvert: (id, reason) => adminRequest(`/admin/hero-adverts/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } }),
  marketCategories: () => adminRequest('/admin/marketplace/categories'),
  createMarketCategory: (body) => adminRequest('/admin/marketplace/categories', { method: 'POST', body }),
  updateMarketCategory: (id, body) => adminRequest(`/admin/marketplace/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  reorderMarketCategories: (body) => adminRequest('/admin/marketplace/categories/reorder', { method: 'PATCH', body }),
  marketTemplate: (id) => adminRequest(`/admin/marketplace/categories/${encodeURIComponent(id)}/template`),
  saveMarketTemplate: (id, attributes) => adminRequest(`/admin/marketplace/categories/${encodeURIComponent(id)}/template`, { method: 'PUT', body: { attributes } }),
  marketAttributes: (params) => adminRequest(`/admin/marketplace/attributes${qs(params)}`),
  createMarketAttribute: (body) => adminRequest('/admin/marketplace/attributes', { method: 'POST', body }),
  updateMarketAttribute: (id, body) => adminRequest(`/admin/marketplace/attributes/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  categoryRequests: (params) => adminRequest(`/admin/marketplace/category-requests${qs(params)}`),
  reviewCategoryRequest: (id, body) => adminRequest(`/admin/marketplace/category-requests/${encodeURIComponent(id)}/review`, { method: 'POST', body }),

  listComplaints: (params) => adminRequest(`/admin/complaints${qs(params)}`),
  getComplaint: (id) => adminRequest(`/admin/complaints/${encodeURIComponent(id)}`),
  createComplaint: (body) => adminRequest('/admin/complaints', { method: 'POST', body }),
  updateComplaint: (id, body) =>
    adminRequest(`/admin/complaints/${encodeURIComponent(id)}`, { method: 'PATCH', body }),

  analyticsOverview: (params) => adminRequest(`/admin/analytics/overview${qs(params)}`),
  analyticsSales: (params) => adminRequest(`/admin/analytics/sales${qs(params)}`),
  analyticsPayouts: (params) => adminRequest(`/admin/analytics/payouts${qs(params)}`),

  listActions: (params) => adminRequest(`/admin/actions${qs(params)}`),

  // Team (owner only)
  listTeam: () => adminRequest('/admin/team'),
  inviteMember: (body) => adminRequest('/admin/team/invitations', { method: 'POST', body }),
  resendInvitation: (id) =>
    adminRequest(`/admin/team/${encodeURIComponent(id)}/resend-invitation`, { method: 'POST' }),
  changeMemberRole: (id, body) =>
    adminRequest(`/admin/team/${encodeURIComponent(id)}/role`, { method: 'PATCH', body }),
  deactivateMember: (id) =>
    adminRequest(`/admin/team/${encodeURIComponent(id)}/deactivate`, { method: 'POST' }),
  reactivateMember: (id, body) =>
    adminRequest(`/admin/team/${encodeURIComponent(id)}/reactivate`, { method: 'POST', body }),
  removeMember: (id) => adminRequest(`/admin/team/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Invitation link (no sign-in)
  getInvitation: (token) => adminRequest(`/admin/auth/invitations/${encodeURIComponent(token)}`),
  // Joining: a phone verified with an SMS code before the password.
  sendInvitePhoneCode: (token, phone) =>
    adminRequest(`/admin/auth/invitations/${encodeURIComponent(token)}/phone/send-code`, { method: 'POST', body: { phone } }),
  verifyInvitePhone: (token, code) =>
    adminRequest(`/admin/auth/invitations/${encodeURIComponent(token)}/phone/verify`, { method: 'POST', body: { code } }),
  acceptInvitation: (token, body) =>
    adminRequest(`/admin/auth/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST', body }),
};
