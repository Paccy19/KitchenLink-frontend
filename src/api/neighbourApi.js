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
  /** A photo or PDF of a message, as a blob URL (the file needs the sign-in token). */
  async attachmentUrl(path) {
    const token = neighbourToken();
    const response = await authFetch(roleOfToken(token), buildUrl(path), {}, { token });
    if (!response.ok) throw new Error('This file could not be opened.');
    return URL.createObjectURL(await response.blob());
  },
};
