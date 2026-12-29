import { apiJson, apiRequestWithToken, buildUrl } from './client';
import { authFetch, getToken, roleOfToken } from './authSession';

/**
 * My Neighbour: people-to-people messages. Works with whichever role is
 * signed in (customer, kitchen or delivery worker); the server resolves it to
 * the person's one-number identity. Polled (no sockets).
 */
// Tokens live in memory (authSession.js) and are renewed from each role's cookie.
export const neighbourToken = () => getToken('customer') || getToken('vendor') || getToken('driver') || null;

const get = (path, params) => apiRequestWithToken(path, neighbourToken(), params);
const send = (method, path, body) => apiJson(method, path, body, {}, neighbourToken());

export const neighbourApi = {
  me: () => get('/neighbour/me'),
  updateMe: (body) => send('PUT', '/neighbour/me', body),
  searchPeople: (params) => get('/neighbour/people', params),
  unreadCount: () => get('/neighbour/unread-count'),
  inbox: (params) => get('/neighbour/conversations', params),
  open: (handle) => send('POST', '/neighbour/conversations', { handle }),
  conversation: (id, params) => get(`/neighbour/conversations/${encodeURIComponent(id)}`, params),
  sendMessage: (id, body) => send('POST', `/neighbour/conversations/${encodeURIComponent(id)}/messages`, body),
  markRead: (id) => send('POST', `/neighbour/conversations/${encodeURIComponent(id)}/read`, {}),
  typing: (id) => send('POST', `/neighbour/conversations/${encodeURIComponent(id)}/typing`, {}),
  archive: (id, archived) => send('PUT', `/neighbour/conversations/${encodeURIComponent(id)}/archive`, { archived }),
  blocked: () => get('/neighbour/blocks'),
  block: (handle) => send('POST', '/neighbour/blocks', { handle }),
  unblock: (handle) => send('DELETE', `/neighbour/blocks/${encodeURIComponent(handle)}`),
  report: (body) => send('POST', '/neighbour/reports', body),
  // Groups (their chat uses the conversation calls above).
  createGroup: (body) => send('POST', '/neighbour/groups', body),
  updateGroup: (id, body) => send('PUT', `/neighbour/groups/${encodeURIComponent(id)}`, body),
  addGroupMembers: (id, handles) => send('POST', `/neighbour/groups/${encodeURIComponent(id)}/members`, { handles }),
  removeGroupMember: (id, handle) => send('DELETE', `/neighbour/groups/${encodeURIComponent(id)}/members/${encodeURIComponent(handle)}`),
  setGroupAdmin: (id, handle, admin) => send('PUT', `/neighbour/groups/${encodeURIComponent(id)}/admins/${encodeURIComponent(handle)}`, { admin }),
  leaveGroup: (id) => send('POST', `/neighbour/groups/${encodeURIComponent(id)}/leave`, {}),
  // Posts: "I need ..." with an optional photo or short video (FormData with `media`).
  posts: (params) => get('/neighbour/posts', params),
  createPost: (body) => send('POST', '/neighbour/posts', body),
  updatePost: (id, body) => send('PUT', `/neighbour/posts/${encodeURIComponent(id)}`, body),
  deletePost: (id) => send('DELETE', `/neighbour/posts/${encodeURIComponent(id)}`),
  // Comments on a post: anyone comments; `parent_id` replies to a comment (one level).
  postComments: (id, params) => get(`/neighbour/posts/${encodeURIComponent(id)}/comments`, params),
  addPostComment: (id, body) => send('POST', `/neighbour/posts/${encodeURIComponent(id)}/comments`, body),
  deletePostComment: (id, commentId) => send('DELETE', `/neighbour/posts/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`),
  // Nearby services: providers list services; customers book a free slot and pay
  // by mobile money. The server decides prices, slots, fees and refunds.
  serviceCategories: () => get('/neighbour/services/categories'),
  services: (params) => get('/neighbour/services', params),
  service: (id) => get(`/neighbour/services/${encodeURIComponent(id)}`),
  myServices: () => get('/neighbour/services/mine'),
  createService: (body) => send('POST', '/neighbour/services', body),
  updateService: (id, body) => send('PUT', `/neighbour/services/${encodeURIComponent(id)}`, body),
  deleteService: (id) => send('DELETE', `/neighbour/services/${encodeURIComponent(id)}`),
  // `extra`: { duration_minutes, team_member_id } from the live price (several services, extras, who serves).
  serviceSlots: (id, date, extra = {}) => get(`/neighbour/services/${encodeURIComponent(id)}/slots`, { date, ...extra }),
  // Service menus: templates, the provider's menu, a provider's public menu, the live price.
  serviceTemplates: (category) => get('/neighbour/services/templates', category ? { category } : undefined),
  addServiceTemplate: (body) => send('POST', '/neighbour/services/from-template', body),
  myServiceMenu: () => get('/neighbour/services/menu'),
  updateServiceMenu: (body) => send('PUT', '/neighbour/services/menu', body),
  providerServiceMenu: (handle) => get(`/neighbour/services/providers/${encodeURIComponent(handle)}`),
  setServiceImage: (id, body) => send('PUT', `/neighbour/services/${encodeURIComponent(id)}/image`, body),
  /** What the server charges for a selection: `{ selection, more_services }`. Nothing is saved. */
  priceService: (id, body) => send('POST', `/neighbour/services/${encodeURIComponent(id)}/price`, body),
  bookService: (id, body) => send('POST', `/neighbour/services/${encodeURIComponent(id)}/bookings`, body),
  // QUOTATION services: ask for a price (answers + preferred time), then accept it and pay.
  requestQuote: (id, body) => send('POST', `/neighbour/services/${encodeURIComponent(id)}/quote-requests`, body),
  bookings: (params) => get('/neighbour/bookings', params),
  booking: (id) => get(`/neighbour/bookings/${encodeURIComponent(id)}`),
  payBooking: (id, phone) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/pay`, { phone }),
  checkBookingPayment: (id) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/payment/check`, {}),
  cancelBooking: (id, reason) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/cancel`, { reason }),
  completeBooking: (id, code) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/complete`, code ? { code } : {}),
  sendQuote: (id, body) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/quote`, body),
  acceptQuote: (id, body) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/accept-quote`, body),
  // A different total after booking: the provider proposes, the customer answers (accept pays more or refunds less).
  proposeAdjustment: (id, body) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/adjustments`, body),
  answerAdjustment: (id, adjustmentId, body) => send('POST', `/neighbour/bookings/${encodeURIComponent(id)}/adjustments/${encodeURIComponent(adjustmentId)}/answer`, body),
  serviceEarnings: () => get('/neighbour/services/earnings'),
  requestServicePayout: (amount, phone) => send('POST', '/neighbour/services/payouts', { amount_rwf: amount, phone }),
  /** A photo, video or PDF of a message or post, as a blob URL (the file needs the sign-in token). */
  async attachmentUrl(path) {
    const token = neighbourToken();
    const response = await authFetch(roleOfToken(token), buildUrl(path), {}, { token });
    if (!response.ok) throw new Error('This file could not be opened.');
    return URL.createObjectURL(await response.blob());
  },
};
