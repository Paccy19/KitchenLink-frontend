/**
 * Ordering at a table (public): what a table's QR code opens.
 * Guests need no account; a signed-in customer's token is sent too (client.js),
 * so their order is also saved to their account.
 *
 * @module api/tableApi
 */
import { apiGet, apiJson, buildUrl, ApiError } from './client';

const t = (token) => encodeURIComponent(token);

/** GET /tables/:token — the kitchen, the table, its departments and the whole menu. */
export const fetchTableMenu = (token) => apiGet(`/tables/${t(token)}`);

/** POST /tables/:token/session — opens or recovers this seat's private customer session. */
export const openTableSession = (token, body = {}, sessionKey = '') =>
  apiJson('POST', `/tables/${t(token)}/session`, body, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});

/**
 * Where the table menu (/menu/:token) keeps a seat's session key. Manual entry
 * and waiter assignment store the key here before opening the seat's menu,
 * so the page recovers the session exactly as after a QR scan.
 */
export const seatSessionStorageKey = (token) => `ofk_table_session_${token}`;

/**
 * POST /dine-in/kitchens/:vendorId/seat-sessions — { table_number, seat_number, guest_name }.
 * Claims the seat through the same checks as its QR code. Returns the seat
 * session plus `seat_token` (open /menu/<seat_token>) and `table`.
 */
export const claimSeatManually = (vendorId, body, sessionKey = '') =>
  apiJson('POST', `/dine-in/kitchens/${encodeURIComponent(vendorId)}/seat-sessions`, body, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});

/** POST /dine-in/kitchens/:vendorId/assistance — { guest_name, note }; returns { request, assistance_key }. */
export const requestSeatAssistance = (vendorId, body = {}, assistanceKey = '') =>
  apiJson('POST', `/dine-in/kitchens/${encodeURIComponent(vendorId)}/assistance`, body, assistanceKey ? { 'X-Assistance-Key': assistanceKey } : {});

/** GET /dine-in/assistance/:id — the guest's own request; `assignment` once a waiter gives a seat. */
export const fetchSeatAssistance = (requestId, assistanceKey) =>
  apiGet(`/dine-in/assistance/${encodeURIComponent(requestId)}`, {}, { 'X-Assistance-Key': assistanceKey });

/** DELETE /dine-in/assistance/:id — the guest no longer needs help. */
export const cancelSeatAssistance = (requestId, assistanceKey) =>
  apiJson('DELETE', `/dine-in/assistance/${encodeURIComponent(requestId)}`, {}, { 'X-Assistance-Key': assistanceKey });

/** POST /tables/:token/orders — { items, guest_name, note }; seat QR orders require the session key. */
export const placeTableOrder = (token, body, sessionKey = '') =>
  apiJson('POST', `/tables/${t(token)}/orders`, body, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});

/** GET /tables/:token/payment-seats — only the caller's seat and active consents. */
export const fetchTablePaymentSeats = (token, sessionKey = '') =>
  apiGet(`/tables/${t(token)}/payment-seats`, {}, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});

/** Payment-consent and Paypack endpoints are scoped to the caller's seat session. */
export const authorizeTablePayment = (token, sessionKey = '') =>
  apiJson('POST', `/tables/${t(token)}/payment-authorizations`, {}, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});
export const acceptTablePaymentAuthorization = (token, code, sessionKey = '') =>
  apiJson('POST', `/tables/${t(token)}/payment-authorizations/join`, { code }, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});
export const revokeTablePaymentAuthorization = (token, authorizationId, sessionKey = '') =>
  apiJson('DELETE', `/tables/${t(token)}/payment-authorizations/${encodeURIComponent(authorizationId)}`, {}, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});
export const startTablePayment = (token, body, sessionKey = '') =>
  apiJson('POST', `/tables/${t(token)}/payments`, body, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});
export const checkTablePayment = (token, paymentId, sessionKey = '') =>
  apiJson('POST', `/tables/${t(token)}/payments/${encodeURIComponent(paymentId)}/check`, {}, sessionKey ? { 'X-Dining-Session-Key': sessionKey } : {});

/** GET /tables/:token/orders/:id — progress per department and the bill (guest key in a header). */
export const fetchTableOrder = (token, orderId, guestKey) =>
  apiGet(`/tables/${t(token)}/orders/${encodeURIComponent(orderId)}`, {}, guestKey ? { 'X-Guest-Key': guestKey } : {});

/** POST /tables/:token/requests — "Call the waiter" / "Bring the bill" ({ kind, note }). */
/** A guest answers the kitchen about a dish it can't make: { choice: remove | swap | cancel }. */
/** A guest has fewer of a dish, or takes it off (quantity 0). */
export const changeTableOrderItem = (token, orderId, itemId, quantity, guestKey) =>
  apiJson('POST', `/tables/${t(token)}/orders/${encodeURIComponent(orderId)}/changes`, { item_id: itemId, quantity }, guestKey ? { 'X-Guest-Key': guestKey } : {});

export const respondTableIssue = (token, orderId, issueId, guestKey, choice) =>
  apiJson('POST', `/tables/${t(token)}/orders/${encodeURIComponent(orderId)}/issues/${encodeURIComponent(issueId)}/respond`, { choice }, guestKey ? { 'X-Guest-Key': guestKey } : {});
export const sendTableRequest = (token, body) => apiJson('POST', `/tables/${t(token)}/requests`, body);
export const fetchTableRequests = (token) => apiGet(`/tables/${t(token)}/requests`);

/** POST /tables/:token/orders/:id/feedback — { rating 1-5, comment, is_public }; guest key in a header. */
export async function sendTableFeedback(token, orderId, guestKey, body) {
  const response = await fetch(buildUrl(`/tables/${t(token)}/orders/${encodeURIComponent(orderId)}/feedback`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(guestKey ? { 'X-Guest-Key': guestKey } : {}) },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error?.message || 'Could not send your rating.', { status: response.status, code: data?.error?.code || '' });
  return data;
}
