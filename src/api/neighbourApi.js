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
  deletePost: (id) => send('DELETE', `/neighbour/posts/${encodeURIComponent(id)}`),
  /** A photo, video or PDF of a message or post, as a blob URL (the file needs the sign-in token). */
  async attachmentUrl(path) {
    const token = neighbourToken();
    const response = await authFetch(roleOfToken(token), buildUrl(path), {}, { token });
    if (!response.ok) throw new Error('This file could not be opened.');
    return URL.createObjectURL(await response.blob());
  },
};
